import { NextResponse } from "next/server";
import { getSiteBanner } from "@/lib/gateway/clients/admin.client";

/** Public. Never fails the page: an unreachable service just means no banner. */
export async function GET() {
  const banner = await getSiteBanner().catch(() => ({ text: "", enabled: false }));
  return NextResponse.json(banner, { headers: { "cache-control": "public, max-age=60" } });
}
