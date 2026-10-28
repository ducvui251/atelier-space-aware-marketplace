import { NextResponse, type NextRequest } from "next/server";
import { getHomeMusic, listMusicTracks } from "@/lib/gateway/clients/admin.client";
import { findExhibitionBySlug } from "@/lib/gateway/clients/exhibition.client";
import { chooseTrack } from "@/lib/music/choose-track";

/**
 * Public. The track to play on this page: the exhibition's own (?exhibition=<slug>), else the homepage track, else none.
 * Never fails the page: a service that is down just means silence (or the homepage track when only the exhibition lookup fails).
 */
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("exhibition");
  const [home, library, exhibition] = await Promise.allSettled([
    getHomeMusic(),
    listMusicTracks(),
    slug ? findExhibitionBySlug(slug) : Promise.resolve(null),
  ]);
  const track =
    home.status === "fulfilled" && library.status === "fulfilled"
      ? chooseTrack({
          homeTrackId: home.value.trackId,
          exhibitionTrackId: exhibition.status === "fulfilled" ? exhibition.value?.musicTrackId : undefined,
          tracks: library.value.items,
        })
      : null;
  return NextResponse.json(
    { track: track ? { id: track.id, title: track.title, url: `/api/media/music/${track.id}` } : null },
    { headers: { "cache-control": "no-store" } },
  );
}
