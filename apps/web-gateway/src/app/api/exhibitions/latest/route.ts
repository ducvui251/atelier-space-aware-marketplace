import { NextResponse } from "next/server";
import { listPublishedExhibitions } from "@/lib/gateway/clients/exhibition.client";
import { pickLatestPublished } from "@/lib/stage/latest-exhibition";

/** Public: where the Exhibitions door leads. Never fails the page: any problem answers { slug: null } (no door shot), uncached. */
export async function GET() {
  try {
    const slug = pickLatestPublished(await listPublishedExhibitions());
    return NextResponse.json({ slug }, { headers: { "cache-control": "public, max-age=60" } });
  } catch {
    return NextResponse.json({ slug: null }, { headers: { "cache-control": "no-store" } });
  }
}
