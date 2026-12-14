import type { Order, ReturnStatus } from "@atelier/contracts";
import { autoCompletesAt, parseAutoCompleteHours } from "../domain/order-completion.ts";

/** One order as the database returns it; both order repositories select exactly these columns. */
export type OrderRow = {
  id: string; buyer_id: string; artwork_id: string; edition_type: Order["editionType"]; total_amount: string; currency: string;
  status: Order["status"]; created_at: string; shipping_address: Order["shippingAddress"];
  shipped_at?: string | null; completed_at?: string | null; return_status?: ReturnStatus | null;
  payment_status?: string | null; payment_provider?: string | null; // only where the listing joins payments
  review_rating?: number | null; review_comment?: string | null; // only where the listing joins reviews (the buyer's own orders)
};

/** When an order shipped and completed and where a return request stands, for a select (`alias` is the orders table's alias, if any). */
export const timelineColumns = (alias?: string): string => {
  const p = alias ? `${alias}.` : "";
  return `${p}shipped_at::text, ${p}completed_at::text, ${p}return_status`;
};

/** Postgres' `::text` timestamp ("2026-11-02 00:00:00.123+00") as an ISO string every browser can parse; anything else is passed through. */
export function iso(value: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)(Z|[+-]\d{2}(?::?\d{2})?)?$/.exec(value);
  if (!m) return value;
  const zone = m[3] ?? "Z";
  const offset = zone === "Z" || zone.includes(":") ? zone : zone.length === 3 ? `${zone}:00` : `${zone.slice(0, 3)}:${zone.slice(3)}`;
  const time = Date.parse(`${m[1]}T${m[2]}${offset}`);
  return Number.isNaN(time) ? value : new Date(time).toISOString();
}

export function mapOrder(row: OrderRow): Order {
  const shippedAt = row.shipped_at ? iso(row.shipped_at) : undefined;
  // When it completes by itself, by this server's own window; a refunded order promises nothing.
  const completesAt = row.payment_status === "refunded" ? null : autoCompletesAt(
    { status: row.status, shippedAt: shippedAt ? new Date(shippedAt) : null, returnStatus: row.return_status ?? null },
    parseAutoCompleteHours(process.env.ORDER_AUTO_COMPLETE_HOURS),
  );
  return {
    id: row.id, buyerId: row.buyer_id, artworkId: row.artwork_id, editionType: row.edition_type, totalAmount: Number(row.total_amount),
    currency: row.currency, status: row.status, createdAt: row.created_at, shippingAddress: row.shipping_address,
    ...(shippedAt ? { shippedAt } : {}),
    ...(row.completed_at ? { completedAt: iso(row.completed_at) } : {}),
    ...(row.return_status ? { returnStatus: row.return_status } : {}),
    ...(completesAt && !Number.isNaN(completesAt.getTime()) ? { autoCompletesAt: completesAt.toISOString() } : {}),
    ...(row.review_rating ? { review: { rating: row.review_rating, ...(row.review_comment ? { comment: row.review_comment } : {}) } } : {}),
  };
}
