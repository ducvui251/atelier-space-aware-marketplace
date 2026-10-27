export interface SweepDeps {
  findStale: (olderThanMinutes: number) => Promise<{ stripeSessionId: string; orderIds: string[] }[]>;
  /** What Stripe says about the session; "unknown" when it cannot be asked. */
  stripeStatus: (stripeSessionId: string) => Promise<"paid" | "unpaid" | "unknown">;
  /**
   * Ends the Stripe session so it can no longer be paid: Stripe keeps a session open for 30 minutes at least, but an
   * order is only held for 15. "paid" means the buyer completed it in the meantime; "unknown" means Stripe could not be asked.
   */
  closeAtStripe: (stripeSessionId: string) => Promise<"closed" | "paid" | "unknown">;
  /** Records a payment Stripe took but our webhook never delivered: the orders become paid and inventory is committed. */
  confirmPaid: (stripeSessionId: string, correlationId: string) => Promise<void>;
  /** The same transition the Stripe expiry webhook performs (cancel orders, fail payments, close the session). */
  expire: (orderIds: string[], correlationId: string) => Promise<{ reservationIds: string[] } | null>;
  release: (reservationIds: string[], correlationId: string) => Promise<void>;
  log: (level: "warn" | "error", message: string, meta?: Record<string, unknown>) => void;
}

/**
 * Closes checkout sessions the buyer abandoned, so their orders stop reading as pending forever when Stripe's expiry
 * webhook never arrives. Stripe is always asked first: a session it reports as paid (or that turns out to be paid while
 * being closed) is CONFIRMED - the buyer was charged, the order must become paid - never cancelled; a session Stripe cannot
 * be asked about is left alone.
 */
export async function sweepAbandonedCheckouts(deps: SweepDeps, olderThanMinutes: number, correlationId: string): Promise<{ expired: number; skipped: number; confirmed: number }> {
  let expired = 0;
  let skipped = 0;
  let confirmed = 0;
  const stuck: string[] = [];
  const settlePaid = async (session: { stripeSessionId: string; orderIds: string[] }) => {
    try {
      await deps.confirmPaid(session.stripeSessionId, correlationId);
      confirmed += 1;
    } catch (error) {
      skipped += 1;
      stuck.push(...session.orderIds);
      deps.log("error", "confirming a paid checkout failed", { stripeSessionId: session.stripeSessionId, error: String(error) });
    }
  };
  for (const session of await deps.findStale(olderThanMinutes)) {
    try {
      const status = await deps.stripeStatus(session.stripeSessionId);
      if (status === "unknown") {
        skipped += 1;
        continue;
      }
      if (status === "paid") {
        await settlePaid(session);
        continue;
      }
      const closed = await deps.closeAtStripe(session.stripeSessionId);
      if (closed === "paid") {
        await settlePaid(session);
        continue;
      }
      if (closed !== "closed") {
        skipped += 1;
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
  // Money Stripe took but our orders never recorded and could not be confirmed now: report it, the next sweep tries again.
  if (stuck.length > 0) deps.log("warn", "checkout paid at Stripe but still open locally, needs confirmation", { orderIds: stuck });
  return { expired, skipped, confirmed };
}
