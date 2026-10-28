import type { Artwork } from "@/types";
import { deriveCountedOptions, type FilterOption } from "./artwork-filters";

export interface ArtworkFilterOptions {
  styleOptions: FilterOption[];
  colorOptions: FilterOption[];
}

const TTL_MS = 5 * 60_000;
let cached: { at: number; options: ArtworkFilterOptions } | undefined;

/** Style/colour dropdown lists for the whole catalog; fetching every artwork per request made the gateway allocate ~5 MB each time. */
export async function loadArtworkFilterOptions(
  fetchAll: () => Promise<Artwork[]>,
  now: number = Date.now(),
): Promise<ArtworkFilterOptions> {
  if (cached && now - cached.at < TTL_MS) return cached.options;
  const artworks = await fetchAll(); // a failure throws and is not cached, so the next request retries
  const options = { styleOptions: deriveCountedOptions(artworks, (a) => a.style), colorOptions: deriveCountedOptions(artworks, (a) => a.dominantColors) };
  cached = { at: now, options };
  return options;
}

/** Test hook. */
export function resetArtworkFilterOptionsCache() { cached = undefined; }
