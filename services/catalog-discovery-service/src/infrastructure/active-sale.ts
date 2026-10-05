import type { SaleSettings } from "@atelier/contracts";

const CACHE_MS = 30_000;
let cached: { sale: SaleSettings | null; at: number } | undefined;

/**
 * The live storewide sale from artist-artwork (the owner of prices), cached
 * for 30 s so search does not call it per request. Any failure answers null
 * (base prices): a pricing outage must never break browsing.
 */
export async function getActiveSale(): Promise<SaleSettings | null> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.sale;
  try {
    const baseUrl = process.env.ARTIST_ARTWORK_SERVICE_URL ?? "http://localhost:4103";
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/v1/artist-artwork/pricing/active`, {
      headers: process.env.ATELIER_INTERNAL_SERVICE_TOKEN ? { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN } : {},
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) throw new Error(`pricing returned ${response.status}`);
    const body = (await response.json()) as { sale: SaleSettings | null };
    cached = { sale: body.sale, at: Date.now() };
    return body.sale;
  } catch {
    return null;
  }
}
