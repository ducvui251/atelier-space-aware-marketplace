/** Stable partition: items whose id is in `ids` first, each group keeping its order. Never mutates `items`. */
export function pinFirst<T extends { id: string }>(items: T[], ids: ReadonlySet<string>): T[] {
  return [...items.filter((item) => ids.has(item.id)), ...items.filter((item) => !ids.has(item.id))];
}

/** Puts the selected artworks first in their configured order. The remaining catalogue keeps its existing order. */
export function rankFirst<T extends { id: string }>(items: T[], ids: readonly string[]): T[] {
  if (!ids.length) return items;
  const remaining = new Map(items.map((item) => [item.id, item]));
  const ranked = ids.flatMap((id) => {
    const item = remaining.get(id);
    remaining.delete(id);
    return item ? [item] : [];
  });
  return [...ranked, ...remaining.values()];
}
