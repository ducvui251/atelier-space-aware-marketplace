import { describe, expect, it } from "vitest";
import {
  BUYER_STATUS,
  buyerOrderCounts,
  dedupeBuyerOrders,
  filterBuyerOrders,
  orderFilterOf,
  stageOf,
  treatExpiredAsCancelled,
  UNPAID_ORDER_WINDOW_MINUTES,
  normalizeBuyerOrders,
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
    expect(BUYER_STATUS.shipped).toEqual({ label: "Completed", variant: "success" }); // shipping completes an order now; old rows read the same
    expect(BUYER_STATUS.completed).toEqual({ label: "Completed", variant: "success" });
    expect(BUYER_STATUS.cancelled).toEqual({ label: "Cancelled", variant: "neutral" });
  });
  it("maps statuses to filters", () => {
    expect(orderFilterOf("pending")).toBe("awaiting");
    expect(orderFilterOf("confirmed")).toBe("awaiting");
    expect(orderFilterOf("paid")).toBe("toShip");
    expect(orderFilterOf("shipped")).toBe("completed");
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
    ["completed", ["s", "d"]],
    ["cancelled", ["x"]],
    ["reported", ["s", "d"]],
  ];
  it.each(filters)("filters by %s", (f, expected) => {
    expect(ids(filterBuyerOrders(list, f, reported))).toEqual(expected);
  });
  it("counts each filter", () => {
    expect(buyerOrderCounts(list, reported)).toEqual({ all: 6, awaiting: 2, toShip: 1, completed: 2, cancelled: 1, reported: 2 });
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

describe("treatExpiredAsCancelled", () => {
  const NOW = Date.parse("2026-10-23T12:00:00Z");
  const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();
  const order = (id: string, status: Order["status"], createdAt: string, paymentStatus: string | null = null) => ({ id, status, createdAt, paymentStatus });

  it("uses the same 15-minute checkout window as the commerce service (the artwork is held 15 minutes, no longer)", () => {
    expect(UNPAID_ORDER_WINDOW_MINUTES).toBe(15);
  });

  it("turns an unpaid pending or confirmed order past the window into a cancelled one", () => {
    const out = treatExpiredAsCancelled([order("p", "pending", minutesAgo(16)), order("c", "confirmed", minutesAgo(60 * 24 * 40)), order("f", "pending", minutesAgo(90), "failed")], NOW);
    expect(out.map((x) => x.status)).toEqual(["cancelled", "cancelled", "cancelled"]);
  });

  it("keeps an order still inside the window, and the one exactly on the edge", () => {
    const out = treatExpiredAsCancelled([order("a", "pending", minutesAgo(14)), order("b", "pending", minutesAgo(15))], NOW);
    expect(out.map((x) => x.status)).toEqual(["pending", "pending"]);
  });

  it("never touches an order that was paid or refunded, however old", () => {
    const old = minutesAgo(60 * 24 * 30);
    const out = treatExpiredAsCancelled([order("s", "pending", old, "success"), order("r", "pending", old, "refunded")], NOW);
    expect(out.map((x) => x.status)).toEqual(["pending", "pending"]);
  });

  it("leaves every other status and unreadable dates alone, and returns the same objects when nothing changes", () => {
    const list = [order("1", "paid", minutesAgo(999)), order("2", "shipped", minutesAgo(999)), order("3", "completed", minutesAgo(999)), order("4", "cancelled", minutesAgo(999)), order("5", "pending", "not a date")];
    const out = treatExpiredAsCancelled(list, NOW);
    expect(out).toEqual(list);
    out.forEach((x, i) => expect(x).toBe(list[i]));
  });

  it("lets the unpaid tab and the one-cancelled-per-buyer rule do the rest", () => {
    // the expired one becomes cancelled, so it no longer counts as Unpaid
    const mapped = treatExpiredAsCancelled([order("old", "pending", minutesAgo(500)), order("fresh", "pending", minutesAgo(5))], NOW);
    expect(mapped.map((x) => stageOf(x))).toEqual(["cancelled", "unpaid"]);
  });
});

describe("normalizeBuyerOrders", () => {
  const NOW = Date.parse("2026-10-27T12:00:00Z");
  const ago = (m: number) => new Date(NOW - m * 60_000).toISOString();
  const order = (id: string, status: Order["status"], createdAt: string, artworkId = id) => ({ id, status, createdAt, artworkId, buyerId: "b" });

  it("keeps an awaiting-payment order only while it is inside the 15-minute hold", () => {
    const out = normalizeBuyerOrders([order("fresh", "pending", ago(14), "w1"), order("stale", "pending", ago(16), "w2")], NOW);
    expect(Object.fromEntries(out.map((x) => [x.id, x.status]))).toEqual({ fresh: "pending", stale: "cancelled" });
  });

  it("never turns a paid, shipped or completed order into a cancelled one, however old", () => {
    const out = normalizeBuyerOrders([order("a", "paid", ago(9999), "w1"), order("b", "shipped", ago(9999), "w2"), order("c", "completed", ago(9999), "w3")], NOW);
    expect(out.map((x) => x.status)).toEqual(["paid", "shipped", "completed"]);
  });

  it("returns the orders without the helper field it adds while working", () => {
    const [first] = normalizeBuyerOrders([order("a", "pending", ago(1))], NOW);
    expect(Object.keys(first).sort()).toEqual(["artworkId", "buyerId", "createdAt", "id", "status"]);
  });
});

describe("stageOf (artist and admin lists)", () => {
  it("reads a shipped order as completed: shipping completes the order, there is no separate Shipped stage in use", () => {
    expect(stageOf({ status: "shipped", paymentStatus: "success" })).toBe("completed");
    expect(stageOf({ status: "completed", paymentStatus: "success" })).toBe("completed");
    expect(stageOf({ status: "paid", paymentStatus: "success" })).toBe("toShip");
    expect(stageOf({ status: "completed", paymentStatus: "refunded" })).toBe("refunded");
  });
});
