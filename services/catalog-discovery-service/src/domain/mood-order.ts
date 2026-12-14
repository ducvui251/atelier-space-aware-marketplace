import type { Artwork } from "@atelier/contracts";

/** Only the works in `rankedIds`, in that order (best mood fit first). */
export function keepMoodOrder(artworks: readonly Artwork[], rankedIds: readonly string[]): Artwork[] {
  const rank = new Map(rankedIds.map((id, index) => [id, index]));
  return artworks.filter((artwork) => rank.has(artwork.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
}
