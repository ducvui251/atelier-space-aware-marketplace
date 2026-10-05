import { z } from "zod";

/** One storewide sale. Dates are ISO strings; the window is [startsAt, endsAt). */
export type SaleSettings = { enabled: boolean; discountPercent: number; startsAt: string | null; endsAt: string | null };
export type PricingStatus = "live" | "scheduled" | "off";
export type PricingOverview = {
  settings: SaleSettings;
  status: PricingStatus;
  history: { actor: string; at: string; before: SaleSettings | null; after: SaleSettings }[];
};

export function isSaleActive(sale: SaleSettings | null, now: Date): boolean {
  if (!sale || !sale.enabled || !sale.startsAt || !sale.endsAt) return false;
  const t = now.getTime();
  return t >= Date.parse(sale.startsAt) && t < Date.parse(sale.endsAt);
}

export function pricingStatus(sale: SaleSettings | null, now: Date): PricingStatus {
  if (!sale || !sale.enabled || !sale.startsAt || !sale.endsAt) return "off";
  if (isSaleActive(sale, now)) return "live";
  return now.getTime() < Date.parse(sale.startsAt) ? "scheduled" : "off";
}

/** Two decimals, and a positive price never rounds down to zero. */
export function effectivePrice(base: number, percent: number): number {
  const discounted = Math.round(base * (1 - percent / 100) * 100) / 100;
  return base > 0 ? Math.max(discounted, 0.01) : discounted;
}

export function applySale<T extends { price: number }>(artwork: T, sale: SaleSettings | null, now: Date): T & { originalPrice?: number; discountPercent?: number } {
  if (!sale || !isSaleActive(sale, now)) return artwork;
  return { ...artwork, price: effectivePrice(artwork.price, sale.discountPercent), originalPrice: artwork.price, discountPercent: sale.discountPercent };
}

const isoDate = z.string().refine((value) => !Number.isNaN(Date.parse(value)), "must be an ISO date");

export const PricingSettingsUpdateSchema = z.object({
  enabled: z.boolean(),
  discountPercent: z.number().min(1).max(90),
  startsAt: isoDate,
  endsAt: isoDate,
}).refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt), { message: "endsAt must be after startsAt", path: ["endsAt"] });
export type PricingSettingsUpdate = z.infer<typeof PricingSettingsUpdateSchema>;

export const SiteBannerUpdateSchema = z.object({ enabled: z.boolean(), text: z.string().max(140) });
export type SiteBannerUpdate = z.infer<typeof SiteBannerUpdateSchema>;

/**
 * Applies the live sale to a list, but never lets a failed pricing lookup (missing table, DB hiccup)
 * break the read: it reports the error and returns the items at base price.
 */
export async function applyLiveSale<T extends { price: number }>(items: T[], loadSale: () => Promise<SaleSettings | null>, now: Date, onError?: (error: unknown) => void): Promise<T[]> {
  let sale: SaleSettings | null;
  try {
    sale = await loadSale();
  } catch (error) {
    onError?.(error);
    return items;
  }
  return items.map((item) => applySale(item, sale, now));
}
