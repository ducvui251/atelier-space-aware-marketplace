import type { Exhibition, ExhibitionPlacement, ExploreStatus } from "@atelier/contracts";
import { requestService } from "../http-client";
import { listPremadeArtworks } from "./artwork.client";
import { linkPremadeModelArtworks, PREMADE_MODEL_ARTWORKS } from "@/components/exhibitions/premade-model-artworks";

export async function getExploreStatus(ids: string[]): Promise<ExploreStatus[]> {
  const result = await requestService<{ items: ExploreStatus[] }>(
    "room-preview",
    `/v1/room-preview/explore?artworkIds=${ids.map(encodeURIComponent).join(",")}`,
  );
  const missing = new Set(ids.filter(id => !result.items.some(item => item.artworkId === id && item.exhibition)));
  if (!missing.size) return result.items;

  // Model paintings have runtime placements rather than database rows. Resolve
  // them with the viewer's mapping so replaced slots and public rooms agree.
  try {
    const catalog = await listPremadeArtworks();
    if (!catalog.some(entry => entry.artwork && missing.has(entry.artwork.id))) return result.items;
    const { items } = await requestService<{ items: Exhibition[] }>("room-preview", "/v1/room-preview/exhibitions?status=published");
    const galleries = items.filter(exhibition => exhibition.status === "published" && exhibition.type !== "public" && PREMADE_MODEL_ARTWORKS[exhibition.roomTemplateId])
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.slug.localeCompare(b.slug));
    const linked = await Promise.all(galleries.map(async exhibition => {
      const { items: placements } = await requestService<{ items: ExhibitionPlacement[] }>("room-preview", `/v1/room-preview/exhibitions/${encodeURIComponent(exhibition.id)}/placements`);
      return { exhibition, artworks: linkPremadeModelArtworks(exhibition, [], catalog, placements) };
    }));
    return ids.map(artworkId => {
      const saved = result.items.find(item => item.artworkId === artworkId);
      if (saved?.exhibition) return saved;
      const match = linked.find(gallery => gallery.artworks.some(work => work.artwork.id === artworkId));
      return { artworkId, exhibition: match ? { slug: match.exhibition.slug, title: match.exhibition.title } : null };
    });
  } catch {
    // Optional model enrichment must not hide working saved-placement links.
    return result.items;
  }
}
