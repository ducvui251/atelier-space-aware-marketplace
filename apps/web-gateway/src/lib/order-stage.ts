import type { Order } from "@/types";
import { latestUnpaidOnly } from "@/lib/utils";

// One status per order instead of an order badge + a payment badge, so lists
// read at a glance. "pendingPayment" = paid but stuck (see commerce earnings);
// "unpaid" = checkout started and never paid.
export const STAGES = {
  toShip: { label: "To ship", variant: "warning" },
  pendingPayment: { label: "Pending payment", variant: "warning" },
  unpaid: { label: "Unpaid", variant: "outline" },
  shipped: { label: "Shipped", variant: "accent" },
  completed: { label: "Completed", variant: "success" },
  refunded: { label: "Refunded", variant: "destructive" },
  cancelled: { label: "Cancelled", variant: "neutral" },
} as const;
export type Stage = keyof typeof STAGES;

export function stageOf(o: Pick<Order, "status"> & { paymentStatus: string | null }): Stage {
  if (o.paymentStatus === "refunded") return "refunded";
  if (o.status === "cancelled") return "cancelled";
  if (o.status === "paid") return "toShip";
  if (o.status === "shipped") return "completed"; // shipping completes an order; rows still in the old status read the same
  if (o.status === "completed") return "completed";
  return o.paymentStatus === "success" ? "pendingPayment" : "unpaid";
}

// Customer-side (/orders) wording: one coloured status per order, plus the filter chips built on it.
export const BUYER_STATUS: Record<Order["status"], { label: string; variant: "warning" | "accent" | "success" | "neutral" }> = {
  pending: { label: "Awaiting payment", variant: "warning" },
  confirmed: { label: "Awaiting payment", variant: "warning" },
  paid: { label: "To ship", variant: "warning" },
  shipped: { label: "Completed", variant: "success" }, // shipping completes an order; rows still in the old status read the same
  completed: { label: "Completed", variant: "success" },
  cancelled: { label: "Cancelled", variant: "neutral" },
};

export type OrderFilter = "all" | "awaiting" | "toShip" | "completed" | "cancelled" | "reported";

export function orderFilterOf(status: Order["status"]): Exclude<OrderFilter, "all" | "reported"> {
  if (status === "pending" || status === "confirmed") return "awaiting";
  if (status === "paid") return "toShip";
  return status === "shipped" ? "completed" : status;
}

export function filterBuyerOrders<T extends { id: string; status: Order["status"] }>(
  orders: T[],
  filter: OrderFilter,
  reportedOrderIds: ReadonlySet<string>,
): T[] {
  if (filter === "all") return orders;
  if (filter === "reported") return orders.filter((o) => reportedOrderIds.has(o.id));
  return orders.filter((o) => orderFilterOf(o.status) === filter);
}

export function buyerOrderCounts<T extends { id: string; status: Order["status"] }>(
  orders: T[],
  reportedOrderIds: ReadonlySet<string>,
): Record<OrderFilter, number> {
  const counts: Record<OrderFilter, number> = { all: 0, awaiting: 0, toShip: 0, completed: 0, cancelled: 0, reported: 0 };
  for (const f of Object.keys(counts) as OrderFilter[]) counts[f] = filterBuyerOrders(orders, f, reportedOrderIds).length;
  return counts;
}

// Repeated checkout attempts collapse (see latestUnpaidOnly); paid/shipped/completed orders always stay.
export function dedupeBuyerOrders<T extends { id: string; artworkId: string; buyerId: string; status: Order["status"]; createdAt: string }>(
  orders: T[],
): T[] {
  const paidLike = new Set<Order["status"]>(["paid", "shipped", "completed"]);
  const tagged = orders.map((o) => ({ o, paymentStatus: paidLike.has(o.status) ? "success" : null }));
  const keep = new Set(latestUnpaidOnly(tagged.map((t) => ({ ...t.o, paymentStatus: t.paymentStatus }))).map((o) => o.id));
  return orders.filter((o) => keep.has(o.id));
}

/** Mirrors CHECKOUT_WINDOW_MINUTES in the commerce service: an unpaid order older than this can no longer be paid. */
export const UNPAID_ORDER_WINDOW_MINUTES = 15;

/**
 * An order that was never paid and is older than the checkout window is dead (the buyer abandoned it), so it is
 * shown as cancelled instead of lingering in the Unpaid tab. Paid and refunded orders are never touched, whatever their
 * age; an unreadable date is left alone. Returns the same object for every order that does not change.
 */
export function treatExpiredAsCancelled<T extends { status: string; createdAt: string; paymentStatus: string | null }>(orders: T[], now: number = Date.now()): T[] {
  return orders.map((o) => {
    if ((o.status !== "pending" && o.status !== "confirmed") || o.paymentStatus === "success" || o.paymentStatus === "refunded") return o;
    const created = Date.parse(o.createdAt);
    return Number.isNaN(created) || now - created <= UNPAID_ORDER_WINDOW_MINUTES * 60_000 ? o : { ...o, status: "cancelled" };
  });
}

/** What the buyer can still do with an order, by status. Shipping completes an order, so review and report open at once. */
export function buyerOrderActions(status: Order["status"], reportOpen: boolean): { continueCheckout: boolean; review: boolean; report: boolean } {
  const done = status === "completed" || status === "shipped";
  return { continueCheckout: status === "pending", review: done, report: done && !reportOpen };
}

/**
 * What the buyer's Orders page shows: an awaiting-payment order older than the 15-minute hold is already cancelled (its
 * artwork is free again), and repeated checkout attempts collapse to the newest. Paid, shipped and completed orders stay.
 */
export function normalizeBuyerOrders<T extends { id: string; artworkId: string; buyerId: string; status: Order["status"]; createdAt: string }>(orders: T[], now: number = Date.now()): T[] {
  const paidLike = new Set<Order["status"]>(["paid", "shipped", "completed"]);
  const aged = treatExpiredAsCancelled(orders.map((o) => ({ ...o, paymentStatus: paidLike.has(o.status) ? "success" : null })), now);
  const statusById = new Map(aged.map((o) => [o.id, o.status]));
  return dedupeBuyerOrders(orders.map((o) => ({ ...o, status: (statusById.get(o.id) ?? o.status) as Order["status"] })));
}
