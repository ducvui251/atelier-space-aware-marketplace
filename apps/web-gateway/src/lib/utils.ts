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

/** Pill-shaped text boxes and lists for a whole form block; tick boxes and radios keep their own shape. */
export const ROUND_FIELDS = "[&_input:not([type=checkbox]):not([type=radio])]:rounded-full [&_select]:rounded-full";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Sign in, then come back to `path` (login/page.tsx follows it only through safeNextPath). */
export function loginHref(path: string): string {
  return `/login?next=${encodeURIComponent(path)}`;
}

/**
 * The `next` page to open after signing in, or null. Only a path on this site: no backslash or control character (raw or
 * %-encoded; URL parsing turns `/\evil.com` and `/<TAB>/evil.com` into `//evil.com`), no `//`, and never back to /login or /signup.
 * The normalized result is checked again (dot segments can collapse `/..//evil.com` into `//evil.com`), so what is returned is
 * exactly what passed the check.
 */
export function safeNextPath(next: string | null | undefined): string | null {
  const out = normalizedNextPath(next);
  return out !== null && normalizedNextPath(out) === out ? out : null;
}

function normalizedNextPath(next: string | null | undefined): string | null {
  if (!next || next.length > 2000 || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  try {
    const decoded = decodeURIComponent(next);
    const url = new URL(next, "http://x");
    if (url.origin !== "http://x") return null;
    const path = decodeURIComponent(url.pathname);
    if (/[\\\u0000-\u001f\u007f]/.test(next + decoded) || /^\/(login|signup)(\/|$)/.test(path)) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null; // malformed %-escape
  }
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
 * Repeated checkout attempts leave several unpaid orders behind. Per buyer and artwork only the newest unpaid one is
 * kept, and a buyer keeps at most one cancelled (unpaid) order in total, the newest. Paid and refunded orders always stay.
 */
export function latestUnpaidOnly<T extends { id: string; artworkId: string; buyerId: string; status: string; createdAt: string; paymentStatus: string | null }>(orders: T[]): T[] {
  const unpaid = orders.filter((o) => o.paymentStatus !== "success" && o.paymentStatus !== "refunded");
  const newestOf = (key: (o: T) => string, among: T[]) => {
    const m = new Map<string, T>();
    for (const o of among) {
      const cur = m.get(key(o));
      if (!cur || o.createdAt > cur.createdAt || (o.createdAt === cur.createdAt && o.id > cur.id)) m.set(key(o), o);
    }
    return m;
  };
  const perArtwork = newestOf((o) => `${o.buyerId}|${o.artworkId}`, unpaid);
  const perBuyerCancelled = newestOf((o) => o.buyerId, unpaid.filter((o) => o.status === "cancelled"));
  return orders.filter(
    (o) =>
      o.paymentStatus === "success" ||
      o.paymentStatus === "refunded" ||
      (perArtwork.get(`${o.buyerId}|${o.artworkId}`) === o && (o.status !== "cancelled" || perBuyerCancelled.get(o.buyerId) === o)),
  );
}
