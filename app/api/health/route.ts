import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
// Liveness only: deliberately does not call Montra or the Elysium RPC, so
// health checks stay cheap and a downstream outage does not flap this.
// Catalogue/simulate failures surface on their own endpoints.
export async function GET() {
  return NextResponse.json(
    { ok: true, service: "leavebehind", chainId: 99901, time: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
