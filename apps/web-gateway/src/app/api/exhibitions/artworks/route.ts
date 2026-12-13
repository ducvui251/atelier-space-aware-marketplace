import type { NextRequest } from "next/server";
import { artworkFitsExhibitionKind, type Artwork } from "@atelier/contracts";
import { listAllArtworksForAdmin, listArtistArtworks, searchCatalogArtworks } from "@/lib/gateway/clients/artwork.client";
import { loadArtworkFilterOptions } from "@/lib/artwork-filter-options";
import { exhibitionServiceError, requireExhibitionActor } from "@/lib/server/exhibition-access";
import { json } from "@/lib/server/respond";

/**
 * Works an exhibition editor may offer. `kind=ai` lists only AI works for an AI exhibition; anything else
 * (the default) lists only works that may hang in an ordinary exhibition, so AI works never turn up there.
 */
function forKind(items: Artwork[], request: NextRequest) {
  const kind = new URL(request.url).searchParams.get("kind") === "ai" ? "ai" : "regular";
  const fitting = items.filter((artwork) => artworkFitsExhibitionKind(artwork, kind));
  return { items: fitting, total: fitting.length };
}

export async function GET(request: NextRequest) {
  const access = await requireExhibitionActor(request);
  if (!access.ok) return access.response;
  try {
    const params = new URL(request.url).searchParams;
    if (params.get("styles") === "1") {
      const { styleOptions } = await loadArtworkFilterOptions(async () => (await searchCatalogArtworks()).items);
      return json({ items: styleOptions.map(({ value }) => value) });
    }
    if (access.actor.role === "artist") {
      const q = params.get("q") ?? undefined;
      if (params.get("all") === "1") {
        const items: Artwork[] = [];
        for (let page = 1; ; page++) {
          const batch = await listArtistArtworks(access.actor.id, { q, page, limit: 60 });
          items.push(...batch.items);
          if (batch.items.length < 60 || batch.total !== undefined && items.length >= batch.total) break;
        }
        return json(forKind(items, request));
      }
      const result = await listArtistArtworks(access.actor.id, { q });
      return json(forKind(result.items, request));
    }
    return json(forKind(await listAllArtworksForAdmin(), request));
  } catch (error) {
    return exhibitionServiceError(error);
  }
}
