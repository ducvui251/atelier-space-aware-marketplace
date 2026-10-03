import type { Order } from "@/types";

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
  if (o.status === "shipped") return "shipped";
  if (o.status === "completed") return "completed";
  return o.paymentStatus === "success" ? "pendingPayment" : "unpaid";
}
