import { ExploreFeaturedResponseSchema } from "@atelier/contracts";

const CACHE_MS = 30_000;
let cached: { ids: ReadonlySet<string>; at: number } | undefined;

export function resetFeaturedCache(): void {
  cached = undefined;
}

/**
 * Ids of artworks currently in an exhibition (owned by room-preview), cached
 * for 30 s. Any failure answers an empty set (and is not cached): an outage
 * there must never break browsing, it only loses the "exhibition first" order.
 */
export async function getFeaturedArtworkIds(deps: { fetch?: typeof fetch; now?: () => number } = {}): Promise<ReadonlySet<string>> {
  const now = deps.now ?? Date.now;
  if (cached && now() - cached.at < CACHE_MS) return cached.ids;
  try {
    const baseUrl = process.env.ROOM_PREVIEW_SERVICE_URL ?? "http://localhost:4107";
    const response = await (deps.fetch ?? fetch)(`${baseUrl.replace(/\/$/, "")}/v1/room-preview/explore/featured`, {
      headers: process.env.ATELIER_INTERNAL_SERVICE_TOKEN ? { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN } : {},
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) throw new Error(`featured returned ${response.status}`);
    const ids = new Set(ExploreFeaturedResponseSchema.parse(await response.json()).artworkIds);
    cached = { ids, at: now() };
    return ids;
  } catch {
    return new Set();
  }
}
