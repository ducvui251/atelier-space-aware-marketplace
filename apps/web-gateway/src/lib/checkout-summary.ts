import type { Artwork } from "@/types";

type Line = Pick<Artwork, "price" | "originalPrice" | "discountPercent">;

const cents = (amount: number) => Math.round(amount * 100) / 100;

/** The money lines of a cart: the original sum, what the live sale took off, and the sale total (what is charged before shipping). */
export function summarizeCart(items: Line[]) {
  const subtotal = cents(items.reduce((sum, item) => sum + (item.originalPrice ?? item.price), 0));
  const total = cents(items.reduce((sum, item) => sum + item.price, 0));
  const discount = cents(subtotal - total);
  return { subtotal, discount, discountPercent: discount > 0 ? (items.find((item) => item.discountPercent)?.discountPercent ?? null) : null, total };
}
