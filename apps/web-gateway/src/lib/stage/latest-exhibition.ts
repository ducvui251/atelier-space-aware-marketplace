import type { Exhibition } from "@atelier/contracts";

/** The exhibition behind the Exhibitions door: the most recently updated published one (ties: slug ascending). */
export function latestPublished<T extends Pick<Exhibition, "slug" | "updatedAt" | "status">>(items: T[]): T | null {
  let best: { item: T; at: number } | null = null;
  for (const e of items) {
    const at = Date.parse(e.updatedAt); // not a string compare: "…00Z" and "…00.000Z" are the same instant
    if (e.status === "published" && (!best || at > best.at || (at === best.at && e.slug < best.item.slug))) best = { item: e, at };
  }
  return best?.item ?? null;
}

export const pickLatestPublished = (items: Pick<Exhibition, "slug" | "updatedAt" | "status">[]): string | null => latestPublished(items)?.slug ?? null;
