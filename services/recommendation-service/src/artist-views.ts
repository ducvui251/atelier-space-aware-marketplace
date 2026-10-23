import { ArtistArtworkViewsResponseSchema } from "@atelier/contracts";

/** The views list shows only this many artworks (the most recently viewed); totals still cover everything. */
export const ARTIST_VIEWS_LIMIT = 20;

type Recent = { artworkId: string; views: number; lastViewedAt: string };

/** Assembles and validates the artist-views response: newest view first (ties by artwork id), capped, totals kept as given. */
export function buildArtistViewsResponse(input: { artistId: string; from: string; to: string; recent: Recent[]; totalViews: number; viewedArtworks: number }) {
  const items = [...input.recent]
    .sort((a, b) => (a.lastViewedAt === b.lastViewedAt ? (a.artworkId < b.artworkId ? -1 : 1) : a.lastViewedAt < b.lastViewedAt ? 1 : -1))
    .slice(0, ARTIST_VIEWS_LIMIT);
  return ArtistArtworkViewsResponseSchema.parse({ artistId: input.artistId, from: input.from, to: input.to, items, totalViews: input.totalViews, viewedArtworks: input.viewedArtworks });
}
