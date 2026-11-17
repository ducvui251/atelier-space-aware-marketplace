import { NextResponse } from "next/server";
import { listPublishedExhibitions } from "@/lib/gateway/clients/exhibition.client";
import { latestPublished } from "@/lib/stage/latest-exhibition";
import { getExhibitionRoomOption } from "@/components/exhibitions/exhibition-room-options";
import { roomStillUrl } from "@/lib/entry/room-still";

/**
 * Public: where the Exhibitions door leads, with what the walk-in needs to show (title, the room's still, how many works).
 * Never fails the page: any problem answers { slug: null } (no door shot), uncached.
 */
export async function GET() {
  try {
    const latest = latestPublished(await listPublishedExhibitions());
    if (!latest) return NextResponse.json({ slug: null }, { headers: { "cache-control": "public, max-age=60" } });
    const thumbnail = getExhibitionRoomOption(latest.roomTemplateId)?.thumbnailFile;
    return NextResponse.json(
      { slug: latest.slug, title: latest.title, imageUrl: roomStillUrl(thumbnail), count: latest.artworkCount },
      { headers: { "cache-control": "public, max-age=60" } },
    );
  } catch {
    return NextResponse.json({ slug: null }, { headers: { "cache-control": "no-store" } });
  }
}
