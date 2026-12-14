import { MoodArtworksResponseSchema, MoodSlugSchema } from "@atelier/contracts";

const CACHE_MS = 5 * 60 * 1000;
const cache = new Map<string, { ids: readonly string[]; at: number }>();

export function resetMoodCache(): void {
  cache.clear();
}

/**
 * Ids of the works with `mood` (owned by recommendation, which reads moods off the pictures), best fit first, cached for
 * 5 minutes. A name that is not a mood answers undefined (the filter is ignored); an unreachable recommendation service
 * answers an empty list, not cached: a mood page with nothing on it, never a wrong one.
 */
export async function getMoodArtworkIds(mood: string, deps: { fetch?: typeof fetch; now?: () => number } = {}): Promise<readonly string[] | undefined> {
  const parsed = MoodSlugSchema.safeParse(mood.toLowerCase());
  if (!parsed.success) return undefined;
  const now = deps.now ?? Date.now;
  const hit = cache.get(parsed.data);
  if (hit && now() - hit.at < CACHE_MS) return hit.ids;
  try {
    const baseUrl = process.env.RECOMMENDATION_SERVICE_URL ?? "http://localhost:4105";
    const response = await (deps.fetch ?? fetch)(`${baseUrl.replace(/\/$/, "")}/v1/recommendation/mood-artworks?mood=${parsed.data}`, {
      headers: process.env.ATELIER_INTERNAL_SERVICE_TOKEN ? { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN } : {},
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`mood-artworks returned ${response.status}`);
    const ids = MoodArtworksResponseSchema.parse(await response.json()).artworkIds;
    cache.set(parsed.data, { ids, at: now() });
    return ids;
  } catch {
    return [];
  }
}
