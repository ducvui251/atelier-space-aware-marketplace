import type { ExploreStatus } from "@atelier/contracts";

export interface PublishedExhibitionRef {
  artworkId: string;
  slug: string;
  title: string;
  updatedAtMs: number;
}

export function buildExploreStatus(
  ids: string[],
  published: PublishedExhibitionRef[],
): ExploreStatus[] {
  return ids.map((artworkId) => {
    const best = published
      .filter((r) => r.artworkId === artworkId)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.slug.localeCompare(b.slug))[0];
    return { artworkId, exhibition: best ? { slug: best.slug, title: best.title } : null };
  });
}
