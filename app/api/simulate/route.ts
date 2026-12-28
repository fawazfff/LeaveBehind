import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, http, parseAbi, parseUnits, formatUnits, type Address } from "viem";
export const dynamic = "force-dynamic";
const client = createPublicClient({ transport: http("https://rpc.elysium.kinetiq.xyz", { timeout: 8000, retryCount: 0 }) });
const compAbi = parseAbi([
  "function assets() view returns (address[])",
  "function previewRedeem(uint256 shares) view returns (uint256[])",
  "function balanceOf(address) view returns (uint256)",
  "function redeem(uint256 shares, address to, uint256 leaveMask, uint256[] minAmounts) returns (uint256[])",
]);
const erc20Abi = parseAbi(["function decimals() view returns (uint8)", "function symbol() view returns (string)"]);
const ADDR = /^0x[a-fA-F0-9]{40}$/;
const bad = (msg: string) => NextResponse.json({ error: msg }, { status: 400 });

// Best-effort per-instance rate limit: this endpoint fans out to the Elysium
// RPC, so cap each caller at 30 simulations a minute. Serverless instances
// each keep their own window; that is enough to stop a single client (or a
// stuck tab re-firing) from hammering the RPC. It never blocks planning:
// the page still shows recipe percentages without a simulation.
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();
function rateLimited(req: NextRequest): number {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim()
    || req.headers.get("x-real-ip") || "unknown";
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    hits.set(ip, recent);
    return Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - recent[0])) / 1000));
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] >= RATE_WINDOW_MS) hits.delete(k);
  return 0;
}

// Read-only: previewRedeem for exact amounts, plus an eth_call simulation of
// the leave-behind redeem from an account that actually holds enough shares
// (the basket creator, or the connected wallet when provided). No transaction
// is ever sent from here.
export async function POST(req: NextRequest) {
  const retryAfter = rateLimited(req);
  if (retryAfter) return NextResponse.json(
    { error: "Too many onchain checks from this connection. Wait a few seconds and try again." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } }
  );
  const len = Number(req.headers.get("content-length") || 0);
  if (len > 4096) return bad("Request too large.");
  let body: any;
  try { body = await req.json(); } catch { return bad("Send JSON with address, shares and leaveIndexes."); }
  const { address, shares, leaveIndexes, account, creator } = body || {};
  if (typeof address !== "string" || !ADDR.test(address)) return bad("Bad Composite address.");
  if (typeof shares !== "number" || !Number.isFinite(shares) || shares <= 0 || shares > 1_000_000)
    return bad("Shares must be above zero (and at most 1,000,000).");
  let sharesRaw: bigint;
  try { sharesRaw = parseUnits(shares.toFixed(18), 18); } catch { return bad("Shares must be a plain number."); }
  if (sharesRaw <= 0n) return bad("Shares must be above zero.");
  if (leaveIndexes !== undefined && !Array.isArray(leaveIndexes)) return bad("leaveIndexes must be a list of leg numbers.");
  const rawLeave: any[] = leaveIndexes || [];
  if (rawLeave.some((i) => !Number.isInteger(i) || i < 0 || i > 255))
    return bad("leaveIndexes must be whole leg numbers, starting at 0.");
  const leave: number[] = [...new Set(rawLeave)].sort((a, b) => a - b);
  for (const [label, a] of [["account", account], ["creator", creator]] as const) {
    if (a !== undefined && a !== null && (typeof a !== "string" || !ADDR.test(a)))
      return bad("Bad " + label + " address.");
  }

  try {
    const [assets, preview] = await Promise.all([
      client.readContract({ address: address as Address, abi: compAbi, functionName: "assets" }),
      client.readContract({ address: address as Address, abi: compAbi, functionName: "previewRedeem", args: [sharesRaw] }),
    ]);
    if (!assets.length || preview.length !== assets.length)
      return NextResponse.json({ error: "That contract did not return a readable recipe." }, { status: 502 });
    if (leave.some((i) => i >= assets.length))
      return bad("That exit marks leg " + leave.find((i) => i >= assets.length) + ", but this basket only has " + assets.length + " legs.");
    let mask = 0n;
    for (const i of leave) mask |= 1n << BigInt(i);

    const decimals = await Promise.all(
      assets.map((a) => client.readContract({ address: a, abi: erc20Abi, functionName: "decimals" }).catch(() => 18))
    );
    const amounts = preview.map((amt, i) => ({
      raw: amt.toString(),
      formatted: formatUnits(amt, decimals[i]),
      decimals: decimals[i],
      left: leave.includes(i),
    }));

    // The connected wallet's own balance, so the page can stop a redeem the
    // wallet cannot cover instead of letting it revert after signing.
    let accountBalance: string | null = null;
    if (account) {
      const bal = await client.readContract({ address: address as Address, abi: compAbi, functionName: "balanceOf", args: [account as Address] }).catch(() => null);
      accountBalance = bal === null ? null : bal.toString();
    }

    let simulated: boolean | null = null;
    let simNote = "";
    const candidates = [account, creator].filter((a) => a && ADDR.test(a)) as Address[];
    for (const who of candidates) {
      const bal = who === account && accountBalance !== null
        ? BigInt(accountBalance)
        : await client.readContract({ address: address as Address, abi: compAbi, functionName: "balanceOf", args: [who] }).catch(() => 0n);
      if (bal < sharesRaw) continue;
      const mins = preview.map((amt, i) => (leave.includes(i) ? 0n : (amt * 9900n) / 10000n));
      try {
        const { result } = await client.simulateContract({
          address: address as Address, abi: compAbi, functionName: "redeem",
          args: [sharesRaw, who, mask, mins], account: who,
        });
        simulated = true;
        simNote = "Contract simulation passed on Elysium. The redeem call itself returned these amounts: " +
          result.map((r, i) => (leave.includes(i) ? "0 (left behind)" : formatUnits(r, decimals[i]))).join(", ") + ".";
      } catch (e: any) {
        simulated = false;
        simNote = leave.length >= assets.length
          ? "Contract simulation reverted, as expected: leaving every leg behind is refused by the contract itself."
          : "Contract simulation reverted: " + (e?.shortMessage || "unknown reason");
      }
      break;
    }
    if (simulated === null) simNote = "Amounts come straight from the contract's previewRedeem. No holder with enough shares was available to simulate the full call.";

    return NextResponse.json({
      assets, amounts, leaveMask: mask.toString(), simulated, simNote,
      sharesRaw: sharesRaw.toString(), accountBalance, chainId: 99901,
    });
  } catch (e: any) {
    return NextResponse.json({ error: "Onchain check failed. " + (e?.shortMessage || "The Elysium RPC did not answer.") }, { status: 502 });
  }
}
