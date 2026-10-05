export interface PerformanceRow {
  artworkId: string;
  views: number | null;
  saves: number;
  salesCount: number;
  revenue: number;
  lastSoldAt: string | null;
}

/**
 * The works worth a row in the artist's performance table: anything with views, saves or sales.
 * An artist with hundreds of listings no longer scrolls through pages of zeros. Biggest earners
 * first, then the most recent sale, then the original order (the sort is stable).
 */
export function selectActiveRows<T extends PerformanceRow>(rows: T[]): { rows: T[]; total: number } {
  const active = rows.filter((row) => row.saves > 0 || (row.views ?? 0) > 0 || row.salesCount > 0);
  active.sort((a, b) => b.revenue - a.revenue || (b.lastSoldAt ?? "").localeCompare(a.lastSoldAt ?? ""));
  return { rows: active, total: rows.length };
}
