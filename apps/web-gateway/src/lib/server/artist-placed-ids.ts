import { MAX_PLACED_IDS } from "@atelier/contracts";
import { getFeaturedArtworkIds } from "@/lib/gateway/clients/explore.client";
import { listArtistArtworkIds } from "@/lib/gateway/clients/artwork.client";

export class TooManyPlacedError extends Error {}

/**
 * The ids of this artist's works that hang in a published exhibition: the exhibited set (room-preview) cut down to what
 * the artist owns (artist-artwork), so the list filter only has to carry the artist's own few ids. Throws if either
 * lookup fails: a filter that silently ignored the exhibitions would show the wrong list.
 */
export async function artistPlacedArtworkIds(
  artistId: string,
  deps: { featured: () => Promise<string[]>; mine: (artistId: string) => Promise<string[]> } = { featured: getFeaturedArtworkIds, mine: listArtistArtworkIds },
): Promise<string[]> {
  const [featured, mine] = await Promise.all([deps.featured(), deps.mine(artistId)]);
  const owned = new Set(mine);
  const placed = [...new Set(featured)].filter((id) => owned.has(id));
  if (placed.length > MAX_PLACED_IDS) throw new TooManyPlacedError(`More than ${MAX_PLACED_IDS} of your works are in exhibitions, too many to filter by`);
  return placed;
}
