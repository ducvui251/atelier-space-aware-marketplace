export type AdminOrderAction = "delete" | "cancel" | "edit-address";
export type OrderFacts = { status: "pending" | "confirmed" | "paid" | "shipped" | "completed" | "cancelled"; paid: boolean; ageMinutes: number; openCheckout: boolean };
export type Refusal = { code: "PAID" | "STILL_PAYABLE" | "PAYMENT_PENDING" | "NOT_ALLOWED"; message: string };

/**
 * What an admin may do to an order. Money and shipping decide it: a paid (or refunded) order is never cancelled or
 * deleted; an unpaid order only after its payment window is over and no checkout session for it is still open (until
 * then Stripe could still take the payment for it); the shipping
 * address can be corrected until the order ships. Returns null when the action is allowed.
 */
export function checkAdminOrderAction(order: OrderFacts, action: AdminOrderAction, windowMinutes: number): Refusal | null {
  if (action === "edit-address") {
    return ["pending", "confirmed", "paid"].includes(order.status) ? null : { code: "NOT_ALLOWED", message: "The address can only be changed before the order ships." };
  }
  if (order.paid) return { code: "PAID", message: "This order was paid, so it cannot be cancelled or deleted." };
  if (order.status === "cancelled") return null;
  if (order.status === "pending" || order.status === "confirmed") {
    // The checkout sweeper closes a session once the payment provider says it was not paid. While one is still open the
    // buyer may have been charged without our confirmation having arrived yet, so the order must stay.
    if (order.openCheckout) return { code: "PAYMENT_PENDING", message: "A checkout for this order is still open at the payment provider, so it might be paid. Try again once it has closed." };
    // `!(age >= window)` so a missing or broken age counts as still payable (fail closed).
    return !(order.ageMinutes >= windowMinutes)
      ? { code: "STILL_PAYABLE", message: `The buyer can still pay this order for another ${Math.ceil(windowMinutes - order.ageMinutes)} minutes. Try again after that.` }
      : null;
  }
  return { code: "NOT_ALLOWED", message: "Only unpaid orders can be cancelled or deleted." };
}
