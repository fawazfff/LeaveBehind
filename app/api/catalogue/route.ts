import { NextResponse } from "next/server";
import { createPublicClient, http, parseAbi, type Address } from "viem";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
// Factory address published by Montra at api.montramarkets.xyz/api/config
const FACTORY = "0x8263e6da770ee872c48a57e934fc633f519205ab" as Address;
const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11" as Address;
const client = createPublicClient({ transport: http("https://rpc.elysium.kinetiq.xyz", { timeout: 10000, retryCount: 2 }) });
const facAbi = parseAbi(["function isComposite(address) view returns (bool)"]);
const compAbi = parseAbi(["function assets() view returns (address[])"]);
const ADDR = /^0x[a-fA-F0-9]{40}$/;

// In-memory cache + in-flight dedupe: the catalogue build fans out to
// Montra plus chunked Elysium multicalls, so concurrent visitors on one
// instance share a single build and repeat hits inside 20s reuse it.
// Errors are never cached, so a transient RPC failure retries next hit.
type CataloguePayload = { composites: any[]; totals: any; chainId: number | null; checkedAt: string };
let cached: { at: number; payload: CataloguePayload } | null = null;
let inflight: Promise<CataloguePayload> | null = null;
const CACHE_MS = 20_000;

async function buildCatalogue(): Promise<CataloguePayload> {
  try {
    const [catRes, chainId] = await Promise.all([
      fetch("https://api.montramarkets.xyz/api/composites?show=all&sort=held&limit=100", {
        headers: { accept: "application/json" }, signal: AbortSignal.timeout(10000), cache: "no-store",
      }),
      client.getChainId().catch(() => null),
    ]);
    if (!catRes.ok) throw new Error("Montra API " + catRes.status);
    const json = await catRes.json();
    const list = (json.composites || []).filter(
      (c: any) => c && ADDR.test(c.address || "") && typeof c.name === "string" && Array.isArray(c.legs)
    );
    let facs: any[] = list.map(() => null);
    let recipes: any[] = list.map(() => null);
    if (chainId === 99901 && list.length) {
      // Chunked multicalls, one chunk at a time. A single 60-contract
      // multicall plus parallel retries got rate-limited by the RPC and
      // silently dropped a third of the recipe checks, which would leave
      // those baskets in API weight order instead of contract recipe order.
      const chunked = async (make: (c: any) => any) => {
        const out: any[] = list.map(() => null);
        for (let s = 0; s < list.length; s += 20) {
          const res = await client.multicall({
            multicallAddress: MULTICALL,
            contracts: list.slice(s, s + 20).map(make),
          }).catch(() => null);
          if (res) res.forEach((r: any, j: number) => { out[s + j] = r.status === "success" ? r.result : null; });
        }
        return out;
      };
      facs = await chunked((c: any) => ({ address: FACTORY, abi: facAbi, functionName: "isComposite", args: [c.address] }));
      recipes = await chunked((c: any) => ({ address: c.address, abi: compAbi, functionName: "assets" }));
      // Retry misses sequentially, twice. Parallel retries are what the RPC
      // rate-limits; a basket that still misses is flagged below and the
      // page refuses to build a transaction for it.
      for (let round = 0; round < 2; round++) {
        const misses = list.map((_: any, i: number) => i).filter((i: number) => facs[i] === null || !recipes[i]);
        if (!misses.length) break;
        for (const i of misses) {
          if (facs[i] === null) {
            facs[i] = await client.readContract({ address: FACTORY, abi: facAbi, functionName: "isComposite", args: [list[i].address] }).catch(() => null);
          }
          if (!recipes[i]) {
            recipes[i] = await client.readContract({ address: list[i].address, abi: compAbi, functionName: "assets" }).catch(() => null);
          }
        }
      }
    }
    const composites = list.map((c: any, i: number) => {
      // CRITICAL: leaveMask bits follow the contract's assets() order, and
      // assets() is not just the recipe legs. For baskets with rewards
      // inside, it also lists the reward tokens (20 of 60 live baskets),
      // and previewRedeem returns an amount for every one of them. The old
      // code dropped those rows, so for a third of baskets the mask bit,
      // the amount labels and the minAmounts all pointed at the wrong
      // tokens. Model every contract asset as a row, in assets() order.
      const valueUsd = Number.isFinite(c.value?.usd) ? c.value.usd : null;
      const byAddress = new Map<string, any>();
      for (const l of c.legs || []) {
        if (!l || !ADDR.test(l.address || "")) continue;
        byAddress.set(l.address.toLowerCase(), {
          address: l.address,
          symbol: typeof l.symbol === "string" ? l.symbol : "?",
          weightBps: Number.isFinite(l.weightBps) ? l.weightBps : null,
          imageUrl: typeof l.imageUrl === "string" ? l.imageUrl : null,
          reward: false,
        });
      }
      for (const r of c.rewardsInside || []) {
        if (!r || !ADDR.test(r.address || "")) continue;
        const existing = byAddress.get(r.address.toLowerCase());
        if (existing) { existing.reward = true; continue; }
        byAddress.set(r.address.toLowerCase(), {
          address: r.address,
          symbol: typeof r.symbol === "string" ? r.symbol : "?",
          // Reward tokens have no recipe weight; price their share of the
          // basket from Montra's per-share USD so percentages stay honest.
          weightBps: valueUsd && Number.isFinite(r.usd) ? Math.round((r.usd / valueUsd) * 10000) : null,
          imageUrl: typeof r.imageUrl === "string" ? r.imageUrl : null,
          reward: true,
        });
      }
      const allRows = [...byAddress.values()];
      const recipe = recipes[i];
      let ordered = allRows;
      let recipeOrder = false;
      if (recipe && recipe.length === allRows.length) {
        const candidate = recipe.map((a: string) => byAddress.get(a.toLowerCase()));
        if (candidate.every(Boolean) && new Set(candidate).size === candidate.length) {
          ordered = candidate;
          recipeOrder = true;
        }
      }
      return {
        address: c.address, name: c.name, symbol: c.symbol || "", byMontra: !!c.byMontra,
        creator: ADDR.test(c.creator || "") ? c.creator : null, createdAt: c.createdAt,
        legs: ordered,
        recipeOrder,
        holders: c.holders ?? null,
        heldUsd: Number.isFinite(c.heldUsd) ? c.heldUsd : null,
        valueUsd,
        pool: !!c.pool,
        imageUrl: typeof c.imageUrl === "string" ? c.imageUrl : null,
        factoryVerified: facs[i] ?? null,
      };
    });
    return { composites, totals: json.totals || null, chainId, checkedAt: new Date().toISOString() };
  } catch (e: any) {
    throw new Error("Could not load the live catalogue. " + (e?.message || ""));
  }
}

export async function GET() {
  try {
    if (cached && Date.now() - cached.at < CACHE_MS) {
      return NextResponse.json(cached.payload, { headers: { "Cache-Control": "public, s-maxage=20, stale-while-revalidate=60", "X-Catalogue-Cache": "hit" } });
    }
    if (!inflight) {
      inflight = buildCatalogue()
        .then((payload) => { cached = { at: Date.now(), payload }; return payload; })
        .finally(() => { inflight = null; });
    }
    const payload = await inflight;
    return NextResponse.json(payload, { headers: { "Cache-Control": "public, s-maxage=20, stale-while-revalidate=60", "X-Catalogue-Cache": "miss" } });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Could not load the live catalogue." }, { status: 502 });
  }
}
