/** The widest date range any analytics endpoint will answer; zero-filled series grow with the range. */
export const MAX_ANALYTICS_RANGE_DAYS = 800;

/** True when `from` and `to` are readable dates, `from <= to`, and the range (both ends counted) is at most `maxDays` days. */
export function isRangeWithinDays(from: string, to: string, maxDays: number): boolean {
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return false;
  return Math.floor((end - start) / 86_400_000) + 1 <= maxDays;
}
