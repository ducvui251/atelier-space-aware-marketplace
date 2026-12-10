import type { Artwork } from "@atelier/contracts";
import { getTopViewed } from "./clients/recommendation.client";

export type TopViewedItem = { id: string; title: string; artist: string; imageUrl: string; price: number; currency: string; views: number | null };
export type Ranked = { artworkId: string; views: number };

const MIN_USABLE = 3;
const TIMEOUT_MS = 2500;
/** More ranked ids than the 10 shown: sold and unverified works are dropped after the ranking. */
const CANDIDATES = 30;

export function toTopViewedItem(a: Artwork, views: number | null): TopViewedItem {
  return { id: a.id, title: a.title, artist: a.artist, imageUrl: a.imageUrl, price: a.price, currency: a.currency, views };
}

/** The ranking read, started alongside the catalog read. Never rejects: any failure or malformed payload is null. */
export async function readTopViewed(): Promise<Ranked[] | null> {
  try {
    const { items } = await getTopViewed(30, CANDIDATES, TIMEOUT_MS);
    return Array.isArray(items) ? items : null;
  } catch {
    return null;
  }
}

/**
 * Pure, no network: ranked ids are looked up in the catalog list already in memory. Ranking order is kept; works
 * missing from it, unverified or unavailable are dropped. The Home page must never break: no ranking, or fewer than
 * MIN_USABLE usable results, falls back to `fallback`.
 */
export function resolveTopViewed(ranked: Ranked[] | null, catalog: Artwork[], max: number, fallback: Artwork[]): TopViewedItem[] {
  const byId = new Map(catalog.map((a) => [a.id, a]));
  const picked: TopViewedItem[] = [];
  for (const { artworkId, views } of ranked ?? []) {
    const a = byId.get(artworkId);
    if (a && a.verificationStatus === "verified" && a.availability === "available") picked.push(toTopViewedItem(a, views));
  }
  if (picked.length >= MIN_USABLE) return picked.slice(0, max);
  return fallback.slice(0, max).map((a) => toTopViewedItem(a, null));
}
