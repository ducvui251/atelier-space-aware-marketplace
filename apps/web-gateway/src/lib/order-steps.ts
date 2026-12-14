import type { Order } from "@/types";

export interface OrderStep { label: string; at?: string; done: boolean }

/** The progress line of one order, Shopee-style: placed → paid → shipped → completed. A cancelled or refunded order ends there. */
export function orderSteps(order: Pick<Order, "status" | "createdAt" | "shippedAt" | "completedAt"> & { paymentStatus?: string | null; paymentProvider?: string | null }): OrderStep[] {
  const placed = { label: "Order placed", at: order.createdAt, done: true };
  if (order.paymentStatus === "refunded") return [placed, { label: "Refunded", done: true }];
  if (order.status === "cancelled") return [placed, { label: "Cancelled", done: true }];
  const shipped = order.status === "shipped" || order.status === "completed";
  const paid = order.paymentStatus === "success" || order.status === "paid" || shipped;
  // Cash on delivery is confirmed at once but paid to the courier.
  const cod = order.paymentProvider === "cod" && order.paymentStatus !== "success";
  return [
    placed,
    { label: cod ? "Pay on delivery" : "Paid", done: cod ? order.status === "completed" : paid },
    { label: "Shipped", at: order.shippedAt, done: shipped },
    { label: "Completed", at: order.completedAt, done: order.status === "completed" },
  ];
}

const METHODS: Record<string, string> = { stripe: "International card (Stripe)", momo: "MoMo", sepay: "Bank transfer (QR)", cod: "Cash on delivery (COD)" };
export const paymentMethodLabel = (provider?: string | null): string => METHODS[provider ?? ""] ?? "—";
