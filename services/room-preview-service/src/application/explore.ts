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
    const matches = published
      .filter((r) => r.artworkId === artworkId)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.slug.localeCompare(b.slug));
    const exhibitions = [...new Map(matches.map(({ slug, title }) => [slug, { slug, title }])).values()];
    return { artworkId, exhibition: exhibitions[0] ?? null, exhibitions };
  });
}
