export interface SweepDeps {
  findStale: (olderThanMinutes: number) => Promise<{ stripeSessionId: string; orderIds: string[] }[]>;
  /** What Stripe says about the session; "unknown" when it cannot be asked. */
  stripeStatus: (stripeSessionId: string) => Promise<"paid" | "unpaid" | "unknown">;
  /**
   * Ends the Stripe session so it can no longer be paid: Stripe keeps a session open for 30 minutes at least, but an
   * order is only held for 15. "paid" means the buyer completed it in the meantime; "unknown" means Stripe could not be asked.
   */
  closeAtStripe: (stripeSessionId: string) => Promise<"closed" | "paid" | "unknown">;
  /** The same transition the Stripe expiry webhook performs (cancel orders, fail payments, close the session). */
  expire: (orderIds: string[], correlationId: string) => Promise<{ reservationIds: string[] } | null>;
  release: (reservationIds: string[], correlationId: string) => Promise<void>;
  log: (level: "warn" | "error", message: string, meta?: Record<string, unknown>) => void;
}

/**
 * Closes checkout sessions the buyer abandoned, so their orders stop reading
 * as pending forever when Stripe's expiry webhook never arrives. A session
 * Stripe reports as paid, or that Stripe cannot be asked about, is left alone:
 * a late payment webhook must never find its order already cancelled.
 */
export async function sweepAbandonedCheckouts(deps: SweepDeps, olderThanMinutes: number, correlationId: string): Promise<{ expired: number; skipped: number }> {
  let expired = 0;
  let skipped = 0;
  const paidButOpen: string[] = [];
  for (const session of await deps.findStale(olderThanMinutes)) {
    try {
      const status = await deps.stripeStatus(session.stripeSessionId);
      if (status !== "unpaid") {
        skipped += 1;
        if (status === "paid") paidButOpen.push(...session.orderIds);
        continue;
      }
      const closed = await deps.closeAtStripe(session.stripeSessionId);
      if (closed !== "closed") {
        skipped += 1;
        if (closed === "paid") paidButOpen.push(...session.orderIds);
        continue;
      }
      const result = await deps.expire(session.orderIds, correlationId);
      if (result) await deps.release(result.reservationIds, correlationId);
      expired += 1;
    } catch (error) {
      skipped += 1;
      deps.log("error", "abandoned checkout sweep failed for one session", { stripeSessionId: session.stripeSessionId, error: String(error) });
    }
  }
  // Money Stripe took but our orders never recorded: not ours to guess at, so report it.
  if (paidButOpen.length > 0) deps.log("warn", "checkout paid at Stripe but still open locally, needs confirmation", { orderIds: paidButOpen });
  return { expired, skipped };
}
