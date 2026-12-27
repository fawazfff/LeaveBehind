import { NextResponse } from "next/server";
import { createPublicClient, http, parseAbi, type Address } from "viem";
export const dynamic = "force-dynamic";
// Factory address published by Montra at api.montramarkets.xyz/api/config
const FACTORY = "0x8263e6da770ee872c48a57e934fc633f519205ab" as Address;
const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11" as Address;
const client = createPublicClient({ transport: http("https://rpc.elysium.kinetiq.xyz", { timeout: 10000, retryCount: 2 }) });
const facAbi = parseAbi(["function isComposite(address) view returns (bool)"]);
const compAbi = parseAbi(["function assets() view returns (address[])"]);

export async function GET() {
  try {
    const [catRes, chainId] = await Promise.all([
      fetch("https://api.montramarkets.xyz/api/composites?show=all&sort=held&limit=100", {
        headers: { accept: "application/json" }, signal: AbortSignal.timeout(10000), cache: "no-store",
      }),
      client.getChainId().catch(() => null),
    ]);
    if (!catRes.ok) throw new Error("Montra API " + catRes.status);
    const json = await catRes.json();
    const list = json.composites || [];
    let facs: any[] = list.map(() => null);
    let recipes: any[] = list.map(() => null);
    if (chainId === 99901 && list.length) {
      // One multicall per question instead of 120 separate RPC calls.
      // The old per-basket calls were rate-limited from the server, most
      // checks came back empty, and legs fell back to API weight order,
      // which does not match the contract recipe order the mask uses.
      const [facRes, assetRes] = await Promise.all([
        client.multicall({
          multicallAddress: MULTICALL,
          contracts: list.map((c: any) => ({ address: FACTORY, abi: facAbi, functionName: "isComposite", args: [c.address] })),
        }).catch(() => null),
        client.multicall({
          multicallAddress: MULTICALL,
          contracts: list.map((c: any) => ({ address: c.address, abi: compAbi, functionName: "assets" })),
        }).catch(() => null),
      ]);
      if (facRes) facs = facRes.map((r: any) => (r.status === "success" ? r.result : null));
      if (assetRes) recipes = assetRes.map((r: any) => (r.status === "success" ? r.result : null));
      // Retry any individual misses once, sequentially, before giving up.
      for (let i = 0; i < list.length; i++) {
        if (facs[i] === null) {
          facs[i] = await client.readContract({ address: FACTORY, abi: facAbi, functionName: "isComposite", args: [list[i].address] }).catch(() => null);
        }
        if (!recipes[i]) {
          recipes[i] = await client.readContract({ address: list[i].address, abi: compAbi, functionName: "assets" }).catch(() => null);
        }
      }
    }
    const composites = list.map((c: any, i: number) => ({
      address: c.address, name: c.name, symbol: c.symbol, byMontra: !!c.byMontra,
      creator: c.creator, createdAt: c.createdAt,
      // CRITICAL: the API lists legs by weight, but leaveMask bits follow the
      // contract's assets() recipe order. Reorder legs into recipe order so
      // bit i always means the leg shown at position i.
      legs: (() => {
        const legs = (c.legs || []).map((l: any) => ({ address: l.address, symbol: l.symbol, weightBps: l.weightBps, imageUrl: l.imageUrl || null }));
        const recipe = recipes[i];
        if (!recipe || recipe.length !== legs.length) return legs;
        const byAddr = new Map(legs.map((l: any) => [l.address.toLowerCase(), l]));
        const ordered = recipe.map((a: string) => byAddr.get(a.toLowerCase()));
        return ordered.every(Boolean) ? ordered : legs;
      })(),
      recipeOrder: !!recipes[i],
      holders: c.holders, heldUsd: c.heldUsd, valueUsd: c.value?.usd ?? null,
      pool: !!c.pool, imageUrl: c.imageUrl || null, factoryVerified: facs[i] ?? null,
    }));
    return NextResponse.json({ composites, totals: json.totals || null, chainId, checkedAt: new Date().toISOString() });
  } catch (e: any) {
    return NextResponse.json({ error: "Could not load the live catalogue. " + (e?.message || "") }, { status: 502 });
  }
}
