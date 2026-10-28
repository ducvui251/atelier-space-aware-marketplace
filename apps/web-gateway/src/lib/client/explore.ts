import type { ExploreStatus } from "@atelier/contracts";
import { useApiResource } from "@/lib/client/hooks";

export type ExploreLinks = Record<string, { slug: string; exhibitions?: { slug: string; title: string; thumbnailUrl?: string }[] }>;

export function exploreLinks(items: ExploreStatus[]): ExploreLinks {
  const links: ExploreLinks = {};
  for (const item of items) {
    if (item.exhibition) links[item.artworkId] = { slug: item.exhibition.slug, ...(item.exhibitions ? { exhibitions: item.exhibitions } : {}) };
  }
  return links;
}

/** Explore-more links for a set of artworks; `{}` while loading, on error or without ids. */
export function useExploreLinks(ids: string[]): ExploreLinks {
  const { data } = useApiResource<{ items: ExploreStatus[] }>(
    ids.length ? `/api/artworks/explore?ids=${ids.map(encodeURIComponent).join(",")}` : null,
  );
  return exploreLinks(data?.items ?? []);
}
