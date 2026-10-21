export const MAX_IDS_PER_REQUEST = 100;

/** One artist-artwork lookup path per chunk of at most 100 distinct ids; none for an empty cart. */
export function artworkLookupPaths(ids: string[]): string[] {
  const unique = [...new Set(ids.filter(Boolean))];
  const paths: string[] = [];
  for (let i = 0; i < unique.length; i += MAX_IDS_PER_REQUEST) {
    paths.push(`/v1/artist-artwork/artworks?status=all&pricing=effective&ids=${unique.slice(i, i + MAX_IDS_PER_REQUEST).join(",")}`);
  }
  return paths;
}
