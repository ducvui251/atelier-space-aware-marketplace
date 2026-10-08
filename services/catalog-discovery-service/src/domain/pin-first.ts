/** Stable partition: items whose id is in `ids` first, each group keeping its order. Never mutates `items`. */
export function pinFirst<T extends { id: string }>(items: T[], ids: ReadonlySet<string>): T[] {
  return [...items.filter((item) => ids.has(item.id)), ...items.filter((item) => !ids.has(item.id))];
}
