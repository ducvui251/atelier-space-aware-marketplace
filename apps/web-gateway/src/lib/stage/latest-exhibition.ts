import type { Exhibition } from "@atelier/contracts";

/** The exhibition behind the Exhibitions door: the most recently updated published one (ties: slug ascending). */
export function pickLatestPublished(items: Pick<Exhibition, "slug" | "updatedAt" | "status">[]): string | null {
  let best: { slug: string; at: number } | null = null;
  for (const e of items) {
    const at = Date.parse(e.updatedAt); // not a string compare: "…00Z" and "…00.000Z" are the same instant
    if (e.status === "published" && (!best || at > best.at || (at === best.at && e.slug < best.slug))) best = { slug: e.slug, at };
  }
  return best?.slug ?? null;
}
