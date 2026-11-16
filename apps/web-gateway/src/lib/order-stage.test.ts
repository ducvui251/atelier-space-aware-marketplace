import { describe, expect, it } from "vitest";
import {
  autoCompleteAt,
  BUYER_STATUS,
  buyerOrderActions,
  buyerOrderCounts,
  buyerStatusOf,
  dedupeBuyerOrders,
  filterBuyerOrders,
  orderFilterOf,
  RETURN_STATUS_LABEL,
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
    expect(BUYER_STATUS.shipped).toEqual({ label: "Shipped", variant: "accent" }); // waiting for the buyer, or 48 h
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

describe("treatExpiredAsCancelled", () => {
  const NOW = Date.parse("2026-10-23T12:00:00Z");
  const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();
  const order = (id: string, status: Order["status"], createdAt: string, paymentStatus: string | null = null) => ({ id, status, createdAt, paymentStatus });

  it("uses the same checkout window as the commerce service: 13 minutes, so the Stripe session is closed before the 15-minute artwork lease ends", () => {
    expect(UNPAID_ORDER_WINDOW_MINUTES).toBe(13);
  });

  it("turns an unpaid pending or confirmed order past the window into a cancelled one", () => {
    const out = treatExpiredAsCancelled([order("p", "pending", minutesAgo(14)), order("c", "confirmed", minutesAgo(60 * 24 * 40)), order("f", "pending", minutesAgo(90), "failed")], NOW);
    expect(out.map((x) => x.status)).toEqual(["cancelled", "cancelled", "cancelled"]);
  });

  it("keeps an order still inside the window, and the one exactly on the edge", () => {
    const out = treatExpiredAsCancelled([order("a", "pending", minutesAgo(12)), order("b", "pending", minutesAgo(13))], NOW);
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

  it("trusts the server's status: an old pending order is NOT turned into a cancelled one (it may have been paid at Stripe; the sweeper settles it within a minute)", () => {
    const out = normalizeBuyerOrders([order("stale", "pending", ago(60), "w2")]);
    expect(out.map((x) => x.status)).toEqual(["pending"]);
  });

  it("still collapses repeated unpaid attempts to the newest one and keeps paid, shipped and completed orders", () => {
    const out = normalizeBuyerOrders([order("old", "pending", ago(60), "w1"), order("new", "pending", ago(5), "w1"), order("a", "paid", ago(9999), "w2"), order("b", "shipped", ago(9999), "w3"), order("c", "completed", ago(9999), "w4")]);
    expect(out.map((x) => x.id)).toEqual(["new", "a", "b", "c"]);
  });

  it("returns the orders unchanged otherwise (no helper field added)", () => {
    const [first] = normalizeBuyerOrders([order("a", "pending", ago(1))]);
    expect(Object.keys(first).sort()).toEqual(["artworkId", "buyerId", "createdAt", "id", "status"]);
  });
});

describe("stages", () => {
  it("a shipped order is Shipped, not Completed; a completed one is Completed", () => {
    expect(stageOf({ status: "shipped", paymentStatus: "success" })).toBe("shipped");
    expect(stageOf({ status: "completed", paymentStatus: "success" })).toBe("completed");
    expect(stageOf({ status: "paid", paymentStatus: "success" })).toBe("toShip");
    expect(stageOf({ status: "shipped", paymentStatus: "refunded" })).toBe("refunded");
  });
});

describe("buyerOrderActions", () => {
  const NOW = Date.parse("2026-11-15T12:00:00Z");
  const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
  const none = { continueCheckout: false, markReceived: false, review: false, report: false, requestReturn: false };

  it("an unpaid order can only continue checkout", () => {
    expect(buyerOrderActions({ status: "pending" }, false, NOW)).toEqual({ ...none, continueCheckout: true });
    expect(buyerOrderActions({ status: "confirmed" }, false, NOW)).toEqual(none);
  });
  it("a paid order that has not shipped offers nothing", () => {
    expect(buyerOrderActions({ status: "paid" }, false, NOW)).toEqual(none);
  });
  it("a shipped order can be marked received, reported or returned, but not reviewed yet", () => {
    expect(buyerOrderActions({ status: "shipped" }, false, NOW)).toEqual({ ...none, markReceived: true, report: true, requestReturn: true });
  });
  it("a completed order can be reviewed and reported, and returned for 7 days", () => {
    expect(buyerOrderActions({ status: "completed", completedAt: daysAgo(3) }, false, NOW)).toEqual({ ...none, review: true, report: true, requestReturn: true });
    expect(buyerOrderActions({ status: "completed", completedAt: daysAgo(8) }, false, NOW).requestReturn).toBe(false);
    expect(buyerOrderActions({ status: "completed" }, false, NOW).requestReturn).toBe(false);
  });
  it("an order in a return (waiting or approved) cannot also be marked received; a declined one can", () => {
    for (const returnStatus of ["requested", "approved"] as const) expect(buyerOrderActions({ status: "shipped", returnStatus }, false, NOW).markReceived).toBe(false);
    expect(buyerOrderActions({ status: "shipped", returnStatus: "rejected" }, false, NOW).markReceived).toBe(true);
  });
  it("an open report hides Report; any return request hides Request return", () => {
    expect(buyerOrderActions({ status: "shipped" }, true, NOW).report).toBe(false);
    for (const returnStatus of ["requested", "approved", "rejected"] as const) {
      expect(buyerOrderActions({ status: "shipped", returnStatus }, false, NOW).requestReturn).toBe(false);
    }
  });
});

describe("autoCompleteAt", () => {
  it("is the time the server says the order completes by itself, and unknown without one", () => {
    expect(autoCompleteAt({ autoCompletesAt: "2026-11-12T00:00:00.000Z" })?.toISOString()).toBe("2026-11-12T00:00:00.000Z");
    expect(autoCompleteAt({})).toBeNull();
    expect(autoCompleteAt({ autoCompletesAt: "not a date" })).toBeNull();
  });
  it("is not shown while a return is waiting or approved, nor for a refunded order, even if a stale value arrives", () => {
    const autoCompletesAt = "2026-11-12T00:00:00.000Z";
    expect(autoCompleteAt({ autoCompletesAt, returnStatus: "requested" })).toBeNull();
    expect(autoCompleteAt({ autoCompletesAt, returnStatus: "approved" })).toBeNull();
    expect(autoCompleteAt({ autoCompletesAt, paymentStatus: "refunded" })).toBeNull();
    expect(autoCompleteAt({ autoCompletesAt, returnStatus: "rejected" })?.toISOString()).toBe(autoCompletesAt);
  });
});

describe("a refunded order", () => {
  it("reads Refunded to the buyer whatever its status, and every other order reads as before", () => {
    expect(buyerStatusOf({ status: "shipped", paymentStatus: "refunded" })).toEqual({ label: "Refunded", variant: "destructive" });
    expect(buyerStatusOf({ status: "completed", paymentStatus: "refunded" })).toEqual({ label: "Refunded", variant: "destructive" });
    expect(buyerStatusOf({ status: "shipped", paymentStatus: "success" })).toEqual(BUYER_STATUS.shipped);
    expect(buyerStatusOf({ status: "paid" })).toEqual(BUYER_STATUS.paid);
  });
  it("offers no Mark as received, return or review, but can still be reported", () => {
    const a = buyerOrderActions({ status: "shipped", paymentStatus: "refunded" }, false, Date.parse("2026-11-15T12:00:00Z"));
    expect(a).toMatchObject({ markReceived: false, requestReturn: false, review: false, report: true });
    expect(buyerOrderActions({ status: "completed", completedAt: "2026-11-14T00:00:00Z", paymentStatus: "refunded" }, false, Date.parse("2026-11-15T12:00:00Z"))).toMatchObject({ review: false, requestReturn: false });
  });
});

describe("return status wording", () => {
  it("says where a return request stands in plain words", () => {
    expect(RETURN_STATUS_LABEL).toEqual({
      requested: "Return requested",
      approved: "Return approved. The refund is on its way.",
      rejected: "Return declined",
    });
  });
});
