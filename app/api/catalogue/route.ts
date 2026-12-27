import { NextResponse } from "next/server";
import { createPublicClient, http, parseAbi, type Address } from "viem";
export const dynamic = "force-dynamic";
// Factory address published by Montra at api.montramarkets.xyz/api/config
const FACTORY = "0x8263e6da770ee872c48a57e934fc633f519205ab" as Address;
const client = createPublicClient({ transport: http("https://rpc.elysium.kinetiq.xyz", { timeout: 8000, retryCount: 0 }) });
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
    const facs: any[] = [];
    const recipes: any[] = [];
    if (chainId === 99901) {
      for (let i = 0; i < list.length; i += 10) {
        const chunk = list.slice(i, i + 10);
        const [r, a] = await Promise.all([
          Promise.allSettled(chunk.map((c: any) => client.readContract({ address: FACTORY, abi: facAbi, functionName: "isComposite", args: [c.address] }))),
          Promise.allSettled(chunk.map((c: any) => client.readContract({ address: c.address, abi: compAbi, functionName: "assets" }))),
        ]);
        facs.push(...r.map((x) => (x.status === "fulfilled" ? x.value : null)));
        recipes.push(...a.map((x) => (x.status === "fulfilled" ? x.value : null)));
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
      holders: c.holders, heldUsd: c.heldUsd, valueUsd: c.value?.usd ?? null,
      pool: !!c.pool, imageUrl: c.imageUrl || null, factoryVerified: facs[i] ?? null,
    }));
    return NextResponse.json({ composites, totals: json.totals || null, chainId, checkedAt: new Date().toISOString() });
  } catch (e: any) {
    return NextResponse.json({ error: "Could not load the live catalogue. " + (e?.message || "") }, { status: 502 });
  }
}
