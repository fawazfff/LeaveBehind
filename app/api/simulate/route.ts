import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, http, parseAbi, formatUnits, type Address } from "viem";
export const dynamic = "force-dynamic";
const client = createPublicClient({ transport: http("https://rpc.elysium.kinetiq.xyz", { timeout: 8000, retryCount: 0 }) });
const compAbi = parseAbi([
  "function assets() view returns (address[])",
  "function previewRedeem(uint256 shares) view returns (uint256[])",
  "function balanceOf(address) view returns (uint256)",
  "function redeem(uint256 shares, address to, uint256 leaveMask, uint256[] minAmounts) returns (uint256[])",
]);
const erc20Abi = parseAbi(["function decimals() view returns (uint8)", "function symbol() view returns (string)"]);

// Read-only: previewRedeem for exact amounts, plus an eth_call simulation of
// the leave-behind redeem from an account that actually holds enough shares
// (the basket creator, or the connected wallet when provided). No transaction
// is ever sent from here.
export async function POST(req: NextRequest) {
  try {
    const { address, shares, leaveIndexes, account, creator } = await req.json();
    if (!/^0x[a-fA-F0-9]{40}$/.test(address || "")) throw new Error("Bad Composite address.");
    const sharesRaw = BigInt(Math.round(Number(shares) * 1e6)) * 10n ** 12n;
    if (sharesRaw <= 0n) throw new Error("Shares must be above zero.");
    const leave: number[] = Array.isArray(leaveIndexes) ? leaveIndexes : [];
    let mask = 0n;
    for (const i of leave) mask |= 1n << BigInt(i);

    const [assets, preview] = await Promise.all([
      client.readContract({ address, abi: compAbi, functionName: "assets" }),
      client.readContract({ address, abi: compAbi, functionName: "previewRedeem", args: [sharesRaw] }),
    ]);
    const decimals = await Promise.all(
      assets.map((a) => client.readContract({ address: a, abi: erc20Abi, functionName: "decimals" }).catch(() => 18))
    );
    const amounts = preview.map((amt, i) => ({
      raw: amt.toString(),
      formatted: formatUnits(amt, decimals[i]),
      decimals: decimals[i],
      left: leave.includes(i),
    }));

    let simulated: boolean | null = null;
    let simNote = "";
    const candidates = [account, creator].filter((a) => a && /^0x[a-fA-F0-9]{40}$/.test(a)) as Address[];
    for (const who of candidates) {
      const bal = await client.readContract({ address, abi: compAbi, functionName: "balanceOf", args: [who] }).catch(() => 0n);
      if (bal < sharesRaw) continue;
      const mins = preview.map((amt, i) => (leave.includes(i) ? 0n : (amt * 9900n) / 10000n));
      try {
        const { result } = await client.simulateContract({
          address, abi: compAbi, functionName: "redeem",
          args: [sharesRaw, who, mask, mins], account: who,
        });
        simulated = true;
        simNote = "Contract simulation passed on Elysium. The redeem call itself returned these amounts: " +
          result.map((r, i) => (leave.includes(i) ? "0 (left behind)" : formatUnits(r, decimals[i]))).join(", ") + ".";
      } catch (e: any) {
        simulated = false;
        simNote = "Contract simulation reverted: " + (e?.shortMessage || "unknown reason");
      }
      break;
    }
    if (simulated === null) simNote = "Amounts come straight from the contract's previewRedeem. No holder with enough shares was available to simulate the full call.";

    return NextResponse.json({ assets, amounts, leaveMask: mask.toString(), simulated, simNote, chainId: 99901 });
  } catch (e: any) {
    return NextResponse.json({ error: "Onchain check failed. " + (e?.shortMessage || e?.message || "") }, { status: 502 });
  }
}
