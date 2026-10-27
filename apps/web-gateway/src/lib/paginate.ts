/** One page of an already loaded list. A page out of range (the list shrank) is clamped, so the view never shows an empty page by mistake. */
export function paginate<T>(items: readonly T[], page: number, pageSize: number): { items: T[]; page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Number.isFinite(page) ? Math.min(Math.max(1, Math.trunc(page)), totalPages) : 1;
  return { items: items.slice((current - 1) * pageSize, current * pageSize), page: current, totalPages };
}
