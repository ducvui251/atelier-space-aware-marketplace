import { ORDER_AUTO_COMPLETE_HOURS, RETURN_WINDOW_DAYS, type OrderStatus, type ReturnStatus } from "@atelier/contracts";

export type ReturnRefusal = "NOT_YET_SHIPPED" | "WINDOW_CLOSED" | "ALREADY_REQUESTED";

/** The ORDER_AUTO_COMPLETE_HOURS setting: a number above zero (fractions allowed, for testing), otherwise the 48-hour default. */
export function parseAutoCompleteHours(raw: string | undefined): number {
  const hours = Number(raw);
  return raw !== undefined && raw.trim() !== "" && Number.isFinite(hours) && hours > 0 ? hours : ORDER_AUTO_COMPLETE_HOURS;
}

/** Shipped orders whose `shipped_at` is at or before this moment complete by themselves. */
export function autoCompleteCutoff(now: Date, hours: number): Date {
  return new Date(now.getTime() - hours * 3_600_000);
}

/**
 * When a shipped order completes by itself (`hours` after it shipped), or null when nothing is promised: it is not shipped, its
 * shipping time is unknown, or a return is waiting or approved (the sweep leaves such an order alone; a declined return lets
 * the clock run again).
 */
export function autoCompletesAt(facts: { status: OrderStatus; shippedAt: Date | null; returnStatus: ReturnStatus | null }, hours: number): Date | null {
  if (facts.status !== "shipped" || facts.shippedAt === null || facts.returnStatus === "requested" || facts.returnStatus === "approved") return null;
  return new Date(facts.shippedAt.getTime() + hours * 3_600_000);
}

/**
 * Why a buyer may not ask to return this order right now, or null when they may: while it is shipped, and for the return
 * window after it completed. One request per order, whatever the answer was, so an earlier request is checked first.
 */
export function returnRefusal(
  facts: { status: OrderStatus; completedAt: Date | null; returnStatus: ReturnStatus | null },
  now: Date,
  windowDays: number = RETURN_WINDOW_DAYS,
): ReturnRefusal | null {
  if (facts.returnStatus !== null) return "ALREADY_REQUESTED";
  if (facts.status === "shipped") return null;
  if (facts.status !== "completed") return "NOT_YET_SHIPPED";
  return facts.completedAt !== null && now.getTime() - facts.completedAt.getTime() <= windowDays * 86_400_000 ? null : "WINDOW_CLOSED";
}
