import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Custom `text-body-sm` etc. are font sizes; without this twMerge reads them as colors and drops `text-primary-foreground`.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["display", "h1", "h2", "h3", "body-lg", "body", "body-sm", "label", "caption", "metadata", "price"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPrice(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      // Whole-dollar prices stay clean; a price with cents (every sale price can have them) shows them, so the label equals the charge.
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

/** "39m", "1h", "7d" — compact relative time for a notification list. Falls back to a date once it's more than a week old, same threshold most feeds use. */
export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * Repeated checkout attempts leave several unpaid orders for one artwork;
 * keep only the newest of those. Orders that were paid or refunded always stay.
 */
export function latestUnpaidOnly<T extends { artworkId: string; createdAt: string; paymentStatus: string | null }>(orders: T[]): T[] {
  const newest = new Map<string, T>();
  for (const o of orders) {
    if (o.paymentStatus === "success" || o.paymentStatus === "refunded") continue;
    const cur = newest.get(o.artworkId);
    if (!cur || o.createdAt > cur.createdAt) newest.set(o.artworkId, o);
  }
  return orders.filter((o) => o.paymentStatus === "success" || o.paymentStatus === "refunded" || newest.get(o.artworkId) === o);
}
