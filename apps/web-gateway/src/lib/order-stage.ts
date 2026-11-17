import { RETURN_WINDOW_DAYS, type ReturnStatus } from "@atelier/contracts";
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
  if (o.status === "shipped") return "shipped"; // waiting for the buyer to confirm, or for the 48 h
  if (o.status === "completed") return "completed";
  return o.paymentStatus === "success" ? "pendingPayment" : "unpaid";
}

// Customer-side (/orders) wording: one coloured status per order, plus the filter chips built on it.
export const BUYER_STATUS: Record<Order["status"], { label: string; variant: "warning" | "accent" | "success" | "neutral" }> = {
  pending: { label: "Awaiting payment", variant: "warning" },
  confirmed: { label: "Awaiting payment", variant: "warning" },
  paid: { label: "To ship", variant: "warning" },
  shipped: { label: "Shipped", variant: "accent" }, // waiting for the buyer to confirm, or for the 48 h
  completed: { label: "Completed", variant: "success" },
  cancelled: { label: "Cancelled", variant: "neutral" },
};

/** What the buyer's status badge says: a refunded payment reads Refunded whatever the order's own status. */
export function buyerStatusOf(order: { status: Order["status"]; paymentStatus?: string | null }): { label: string; variant: "warning" | "accent" | "success" | "neutral" | "destructive" } {
  return order.paymentStatus === "refunded" ? { label: "Refunded", variant: "destructive" } : BUYER_STATUS[order.status];
}

export type OrderFilter = "all" | "awaiting" | "toShip" | "shipped" | "completed" | "cancelled" | "reported";

export function orderFilterOf(status: Order["status"]): Exclude<OrderFilter, "all" | "reported"> {
  if (status === "pending" || status === "confirmed") return "awaiting";
  if (status === "paid") return "toShip";
  return status;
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
  const counts: Record<OrderFilter, number> = { all: 0, awaiting: 0, toShip: 0, shipped: 0, completed: 0, cancelled: 0, reported: 0 };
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
export const UNPAID_ORDER_WINDOW_MINUTES = 13;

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

/**
 * What the buyer can still do with an order. A shipped order waits for "Mark as received" (or 48 hours); review opens once it
 * has completed; a return may be asked for while it is shipped and for the return window after it completed, once.
 */
export function buyerOrderActions(
  order: { status: Order["status"]; completedAt?: string; returnStatus?: ReturnStatus; paymentStatus?: string | null },
  reportOpen: boolean,
  now: number = Date.now(),
): { continueCheckout: boolean; markReceived: boolean; review: boolean; report: boolean; requestReturn: boolean } {
  const refunded = order.paymentStatus === "refunded"; // the money went back: nothing left to confirm, review or return
  const shipped = order.status === "shipped" && !refunded;
  const completed = order.status === "completed" && !refunded;
  const completedAt = order.completedAt ? Date.parse(order.completedAt) : NaN;
  const insideReturnWindow = completed && !Number.isNaN(completedAt) && now - completedAt <= RETURN_WINDOW_DAYS * 86_400_000;
  return {
    continueCheckout: order.status === "pending",
    markReceived: shipped && order.returnStatus !== "requested" && order.returnStatus !== "approved",
    review: completed,
    report: (order.status === "shipped" || order.status === "completed") && !reportOpen,
    requestReturn: order.returnStatus === undefined && (shipped || insideReturnWindow),
  };
}

/**
 * When a shipped order completes by itself, as the server says (its own window): null when it gives none, and never shown while
 * a return is waiting or approved or the payment was refunded, even if a stale value arrives.
 */
export function autoCompleteAt(order: { autoCompletesAt?: string; returnStatus?: ReturnStatus; paymentStatus?: string | null }): Date | null {
  if (order.returnStatus === "requested" || order.returnStatus === "approved" || order.paymentStatus === "refunded") return null;
  const at = order.autoCompletesAt ? Date.parse(order.autoCompletesAt) : NaN;
  return Number.isNaN(at) ? null : new Date(at);
}

export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  requested: "Return requested",
  approved: "Return approved. The refund is on its way.",
  rejected: "Return declined",
};

/**
 * What the buyer's Orders page shows: repeated checkout attempts collapse to the newest one; paid, shipped and completed
 * orders stay. The status comes from the server: an abandoned order is cancelled by the checkout sweeper (within a minute
 * of the 13-minute hold), and one Stripe says was paid is confirmed by it - guessing "expired" from the age here could
 * show a charged order as cancelled.
 */
export function normalizeBuyerOrders<T extends { id: string; artworkId: string; buyerId: string; status: Order["status"]; createdAt: string }>(orders: T[]): T[] {
  return dedupeBuyerOrders(orders);
}
