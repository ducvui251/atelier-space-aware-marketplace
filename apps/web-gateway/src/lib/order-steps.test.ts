import { describe, expect, it } from "vitest";
import { orderSteps, paymentMethodLabel } from "./order-steps";

const base = { createdAt: "2026-12-13T09:00:00Z" };
const done = (steps: { label: string; done: boolean }[]) => steps.filter((s) => s.done).map((s) => s.label);

describe("orderSteps", () => {
  it("marks how far the order got", () => {
    expect(done(orderSteps({ ...base, status: "pending", paymentStatus: "pending" }))).toEqual(["Order placed"]);
    expect(done(orderSteps({ ...base, status: "shipped", paymentStatus: "success" }))).toEqual(["Order placed", "Paid", "Shipped"]);
  });

  it("does not call a cash-on-delivery order paid before it arrives", () => {
    expect(done(orderSteps({ ...base, status: "paid", paymentStatus: "pending", paymentProvider: "cod" }))).toEqual(["Order placed"]);
  });

  it("ends a cancelled or refunded order there", () => {
    expect(orderSteps({ ...base, status: "cancelled" }).map((s) => s.label)).toEqual(["Order placed", "Cancelled"]);
    expect(orderSteps({ ...base, status: "completed", paymentStatus: "refunded" })[1]!.label).toBe("Refunded");
  });

  it("names the payment method", () => {
    expect(paymentMethodLabel("sepay")).toBe("Bank transfer (QR)");
    expect(paymentMethodLabel(null)).toBe("—");
  });
});
