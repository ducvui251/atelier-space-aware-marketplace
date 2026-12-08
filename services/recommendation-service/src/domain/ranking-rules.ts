import type { Artwork } from "@atelier/contracts";

export interface RecommendationSignals {
  artworks: readonly Artwork[];
  savedArtworkIds: ReadonlySet<string>;
  followedArtistIds: ReadonlySet<string>;
  /** 0..1 per artwork: how much it looks like a saved one. Absent until image vectors exist. */
  visualAffinity?: ReadonlyMap<string, number>;
}

export interface RecommendationResult { items: Artwork[]; reason: "personalized" | "curated"; }

/** Hand-picked weights, not tuned against any data. Styles (technique, subject, genre, movement) say more than colours. */
export const WEIGHTS = { style: 1, color: 0.5, followedArtist: 2, visual: 3 } as const;

export function rankRecommendations(data: RecommendationSignals, limit = 6): RecommendationResult {
  const curated = data.artworks.filter((artwork) => artwork.verificationStatus === "verified" && artwork.availability === "available").slice(0, limit);
  if (data.savedArtworkIds.size === 0 && data.followedArtistIds.size === 0) return { items: curated, reason: "curated" };
  const styles = new Map<string, number>();
  const colors = new Map<string, number>();
  const count = (tags: Map<string, number>, tag: string) => tags.set(tag, (tags.get(tag) ?? 0) + 1);
  let saved = 0;
  for (const artwork of data.artworks) {
    if (!data.savedArtworkIds.has(artwork.id)) continue;
    saved += 1;
    for (const tag of artwork.style) count(styles, tag);
    for (const tag of artwork.dominantColors) count(colors, tag);
  }
  const overlap = (tags: Map<string, number>, own: readonly string[]) => own.reduce((sum, tag) => sum + (tags.get(tag) ?? 0), 0);
  const score = (artwork: Artwork) =>
    // Per saved work, so that saving a lot does not drown out the other signals.
    (WEIGHTS.style * overlap(styles, artwork.style) + WEIGHTS.color * overlap(colors, artwork.dominantColors)) / Math.max(1, saved)
    + (data.followedArtistIds.has(artwork.artistId) ? WEIGHTS.followedArtist : 0)
    + WEIGHTS.visual * (data.visualAffinity?.get(artwork.id) ?? 0);
  const scored = data.artworks
    .filter((artwork) => artwork.availability === "available" && !data.savedArtworkIds.has(artwork.id) && artwork.verificationStatus !== "rejected")
    .map((artwork) => ({ artwork, score: score(artwork) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.artwork);
  return scored.length > 0 ? { items: scored, reason: "personalized" } : { items: curated, reason: "curated" };
}
