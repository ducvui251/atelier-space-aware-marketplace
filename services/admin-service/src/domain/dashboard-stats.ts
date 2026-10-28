/** The last `days` items are the current period, everything before them the previous one. */
export function splitTrend<T>(series: T[], days: number): { previous: T[]; current: T[] } {
  const cut = Math.max(0, series.length - days);
  return { previous: series.slice(0, cut), current: series.slice(cut) };
}

export interface TopSellerRow { artworkId: string; revenue: number; orders: number }
export interface ArtworkInfo { title: string; artistId: string; artist: string }

/**
 * Admin's Top sellers: artworks by orders then revenue, artists by revenue. An artwork that no longer exists keeps its row
 * as "Removed artwork" but belongs to no artist.
 */
export function rankTopSellers(rows: TopSellerRow[], artworks: Map<string, ArtworkInfo>, limit = 5) {
  const topArtworks = rows
    .map((row) => {
      const info = artworks.get(row.artworkId);
      return { artworkId: row.artworkId, title: info?.title ?? "Removed artwork", artistName: info?.artist ?? "—", revenue: row.revenue, orders: row.orders };
    })
    .sort((a, b) => b.orders - a.orders || b.revenue - a.revenue)
    .slice(0, limit);

  const byArtist = new Map<string, { artistId: string; name: string; revenue: number; orders: number }>();
  for (const row of rows) {
    const info = artworks.get(row.artworkId);
    if (!info) continue;
    const entry = byArtist.get(info.artistId) ?? { artistId: info.artistId, name: info.artist, revenue: 0, orders: 0 };
    entry.revenue += row.revenue;
    entry.orders += row.orders;
    byArtist.set(info.artistId, entry);
  }
  const artists = [...byArtist.values()].sort((a, b) => b.revenue - a.revenue || b.orders - a.orders).slice(0, limit);
  return { artists, artworks: topArtworks };
}
