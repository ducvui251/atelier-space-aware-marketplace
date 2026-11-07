import type { Exhibition, ExhibitionPlacement, ExploreStatus } from "@atelier/contracts";
import { requestService } from "../http-client";
import { listPremadeArtworks } from "./artwork.client";
import { linkPremadeModelArtworks, PREMADE_MODEL_ARTWORKS } from "@/components/exhibitions/premade-model-artworks";
import { getExhibitionRoomOption } from "@/components/exhibitions/exhibition-room-options";
import { displayableImageUrl } from "@/lib/image-hosts";

export async function getExploreStatus(ids: string[]): Promise<ExploreStatus[]> {
  const result = await requestService<{ items: ExploreStatus[] }>(
    "room-preview",
    `/v1/room-preview/explore?artworkIds=${ids.map(encodeURIComponent).join(",")}`,
  );
  const requested = new Set(ids);

  // Model paintings have runtime placements rather than database rows. Resolve
  // them with the viewer's mapping so replaced slots and public rooms agree.
  try {
    const { items } = await requestService<{ items: Exhibition[] }>("room-preview", "/v1/room-preview/exhibitions?status=published");
    const catalog = await listPremadeArtworks();
    const hasModelArtworks = catalog.some(entry => entry.artwork && requested.has(entry.artwork.id));
    const galleries = items.filter(exhibition => hasModelArtworks && exhibition.status === "published" && exhibition.type === "individual" && PREMADE_MODEL_ARTWORKS[exhibition.roomTemplateId])
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.slug.localeCompare(b.slug));
    const linked = await Promise.all(galleries.map(async exhibition => {
      const { items: placements } = await requestService<{ items: ExhibitionPlacement[] }>("room-preview", `/v1/room-preview/exhibitions/${encodeURIComponent(exhibition.id)}/placements`);
      return { exhibition, artworks: linkPremadeModelArtworks(exhibition, [], catalog, placements) };
    }));
    return ids.map(artworkId => {
      const saved = result.items.find(item => item.artworkId === artworkId);
      const matches = linked.filter(gallery => gallery.artworks.some(work => work.artwork.id === artworkId));
      const refs = [...(saved?.exhibitions ?? (saved?.exhibition ? [saved.exhibition] : [])),
        ...matches.map(({ exhibition }) => ({ slug: exhibition.slug, title: exhibition.title }))];
      const exhibitions = [...new Map(refs.map(ref => [ref.slug, ref])).values()].map(ref => {
        const exhibition = items.find(item => item.slug === ref.slug && item.status === "published");
        const thumbnail = exhibition && getExhibitionRoomOption(exhibition.roomTemplateId)?.thumbnailFile;
        const thumbnailUrl = displayableImageUrl(exhibition?.scene?.imagePlacements?.[0]?.imageUrl) || (thumbnail ? `/pre-made-models/${thumbnail}` : "");
        return thumbnailUrl ? { ...ref, thumbnailUrl } : ref;
      });
      return { artworkId, exhibition: exhibitions[0] ?? null, exhibitions };
    });
  } catch {
    // Optional model enrichment must not hide working saved-placement links.
    return result.items;
  }
}

/** Every artwork that hangs in a published, non-private exhibition (saved placements only; model-room runtime links are not in this list). */
export async function getFeaturedArtworkIds(): Promise<string[]> {
  const { artworkIds } = await requestService<{ artworkIds: string[] }>("room-preview", "/v1/room-preview/explore/featured");
  return artworkIds;
}
