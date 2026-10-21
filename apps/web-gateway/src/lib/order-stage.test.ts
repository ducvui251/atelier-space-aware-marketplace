import { describe, expect, it } from "vitest";
import {
  BUYER_STATUS,
  buyerOrderCounts,
  dedupeBuyerOrders,
  filterBuyerOrders,
  orderFilterOf,
  type OrderFilter,
} from "./order-stage";
import type { Order } from "@/types";

const o = (id: string, status: Order["status"], extra: Partial<{ artworkId: string; buyerId: string; createdAt: string }> = {}) => ({
  id, status, artworkId: "a1", buyerId: "b1", createdAt: "2026-10-01T00:00:00Z", ...extra,
});
const ids = (l: { id: string }[]) => l.map((x) => x.id);

describe("buyer status mapping", () => {
  it("labels and colours every status", () => {
    expect(BUYER_STATUS.pending).toEqual({ label: "Awaiting payment", variant: "warning" });
    expect(BUYER_STATUS.confirmed).toEqual({ label: "Awaiting payment", variant: "warning" });
    expect(BUYER_STATUS.paid).toEqual({ label: "To ship", variant: "warning" });
    expect(BUYER_STATUS.shipped).toEqual({ label: "Shipped", variant: "accent" });
    expect(BUYER_STATUS.completed).toEqual({ label: "Completed", variant: "success" });
    expect(BUYER_STATUS.cancelled).toEqual({ label: "Cancelled", variant: "neutral" });
  });
  it("maps statuses to filters", () => {
    expect(orderFilterOf("pending")).toBe("awaiting");
    expect(orderFilterOf("confirmed")).toBe("awaiting");
    expect(orderFilterOf("paid")).toBe("toShip");
    expect(orderFilterOf("shipped")).toBe("shipped");
    expect(orderFilterOf("completed")).toBe("completed");
    expect(orderFilterOf("cancelled")).toBe("cancelled");
  });
});

describe("filterBuyerOrders / buyerOrderCounts", () => {
  const list = [o("p", "pending"), o("c", "confirmed"), o("pd", "paid"), o("s", "shipped"), o("d", "completed"), o("x", "cancelled")];
  const reported = new Set(["s", "d"]);
  const filters: [OrderFilter, string[]][] = [
    ["all", ["p", "c", "pd", "s", "d", "x"]],
    ["awaiting", ["p", "c"]],
    ["toShip", ["pd"]],
    ["shipped", ["s"]],
    ["completed", ["d"]],
    ["cancelled", ["x"]],
    ["reported", ["s", "d"]],
  ];
  it.each(filters)("filters by %s", (f, expected) => {
    expect(ids(filterBuyerOrders(list, f, reported))).toEqual(expected);
  });
  it("counts each filter", () => {
    expect(buyerOrderCounts(list, reported)).toEqual({ all: 6, awaiting: 2, toShip: 1, shipped: 1, completed: 1, cancelled: 1, reported: 2 });
  });
});

describe("dedupeBuyerOrders", () => {
  it("collapses three cancelled orders of one buyer to the newest", () => {
    const list = [
      o("c1", "cancelled", { artworkId: "a1", createdAt: "2026-10-01T00:00:00Z" }),
      o("c2", "cancelled", { artworkId: "a2", createdAt: "2026-10-03T00:00:00Z" }),
      o("c3", "cancelled", { artworkId: "a3", createdAt: "2026-10-02T00:00:00Z" }),
    ];
    expect(ids(dedupeBuyerOrders(list))).toEqual(["c2"]);
  });
  it("a newer pending order hides an older cancelled one for the same artwork", () => {
    const list = [o("old", "cancelled", { createdAt: "2026-10-01T00:00:00Z" }), o("new", "pending", { createdAt: "2026-10-02T00:00:00Z" })];
    expect(ids(dedupeBuyerOrders(list))).toEqual(["new"]);
  });
  it("keeps two paid orders for the same artwork and buyer", () => {
    expect(ids(dedupeBuyerOrders([o("p1", "paid"), o("p2", "paid", { createdAt: "2026-10-02T00:00:00Z" })]))).toEqual(["p1", "p2"]);
  });
  it("never drops shipped or completed orders", () => {
    const list = [
      o("s", "shipped", { createdAt: "2026-10-01T00:00:00Z" }),
      o("d", "completed", { createdAt: "2026-10-02T00:00:00Z" }),
      o("n", "pending", { createdAt: "2026-10-03T00:00:00Z" }),
    ];
    expect(ids(dedupeBuyerOrders(list))).toEqual(["s", "d", "n"]);
  });
});
