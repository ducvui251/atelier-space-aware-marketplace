export type AdminOrderAction = "delete" | "cancel" | "edit-address";
export type OrderFacts = { status: "pending" | "confirmed" | "paid" | "shipped" | "completed" | "cancelled"; paid: boolean; ageMinutes: number };
export type Refusal = { code: "PAID" | "STILL_PAYABLE" | "NOT_ALLOWED"; message: string };

/**
 * What an admin may do to an order. Money and shipping decide it: a paid (or refunded) order is never cancelled or
 * deleted; an unpaid order only after its payment window is over (until then Stripe could still take the payment for it);
 * the shipping address can be corrected until the order ships. Returns null when the action is allowed.
 */
export function checkAdminOrderAction(order: OrderFacts, action: AdminOrderAction, windowMinutes: number): Refusal | null {
  if (action === "edit-address") {
    return ["pending", "confirmed", "paid"].includes(order.status) ? null : { code: "NOT_ALLOWED", message: "The address can only be changed before the order ships." };
  }
  if (order.paid) return { code: "PAID", message: "This order was paid, so it cannot be cancelled or deleted." };
  if (order.status === "cancelled") return null;
  if (order.status === "pending" || order.status === "confirmed") {
    return order.ageMinutes < windowMinutes
      ? { code: "STILL_PAYABLE", message: `The buyer can still pay this order for another ${Math.ceil(windowMinutes - order.ageMinutes)} minutes. Try again after that.` }
      : null;
  }
  return { code: "NOT_ALLOWED", message: "Only unpaid orders can be cancelled or deleted." };
}
