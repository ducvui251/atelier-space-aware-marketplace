import { describe, expect, it } from "vitest";
import {
  averageOrderValue,
  cancellationRate,
  compactMoney,
  deltaView,
  percentDelta,
  rateDeltaPoints,
  sliceTrend,
  sparklinePoints,
  waitingLabel,
  windowTotals,
} from "./admin-dashboard";

describe("percentDelta", () => {
  it("is the relative change against the previous period", () => {
    expect(percentDelta(120, 100)).toEqual({ kind: "pct", value: 20 });
    expect(percentDelta(0, 50)).toEqual({ kind: "pct", value: -100 });
  });

  it("never divides by zero: a first sale is new, nothing at all is none", () => {
    expect(percentDelta(5, 0)).toEqual({ kind: "new" });
    expect(percentDelta(0, 0)).toEqual({ kind: "none" });
  });
});

describe("averages and rates", () => {
  it("average order value is revenue per paid order, and unknown with no orders", () => {
    expect(averageOrderValue(700, 2)).toBe(350);
    expect(averageOrderValue(0, 0)).toBeNull();
  });

  it("cancellation rate is cancelled over cancelled plus paid, and unknown with neither", () => {
    expect(cancellationRate({ paid: 0, cancelled: 0 })).toBeNull();
    expect(cancellationRate({ paid: 9, cancelled: 1 })).toBeCloseTo(0.1);
  });

  it("a rate delta is measured in percentage points", () => {
    expect(rateDeltaPoints(0.06, 0.08)).toEqual({ kind: "pct", value: expect.closeTo(-2, 5) });
    expect(rateDeltaPoints(null, 0.1)).toEqual({ kind: "none" });
    expect(rateDeltaPoints(0.1, null)).toEqual({ kind: "none" });
    expect(rateDeltaPoints(0, null)).toEqual({ kind: "none" });
  });
});

describe("deltaView", () => {
  it("words the change and says whether it is good for the platform", () => {
    expect(deltaView({ kind: "pct", value: 18 }, { higherIsBetter: true })).toEqual({ text: "18%", arrow: "up", good: true });
    expect(deltaView({ kind: "pct", value: 18 }, { higherIsBetter: false })).toEqual({ text: "18%", arrow: "up", good: false });
    expect(deltaView({ kind: "pct", value: -4 }, { higherIsBetter: true })).toEqual({ text: "4%", arrow: "down", good: false });
  });

  it("supports percentage points, new and none", () => {
    expect(deltaView({ kind: "pct", value: -2 }, { higherIsBetter: false, unit: "pts" })).toEqual({ text: "2 pts", arrow: "down", good: true });
    expect(deltaView({ kind: "new" }, { higherIsBetter: true })).toEqual({ text: "new", arrow: "up", good: true });
    expect(deltaView({ kind: "none" }, { higherIsBetter: true })).toEqual({ text: "—", arrow: "flat", good: null });
    expect(deltaView({ kind: "pct", value: 0 }, { higherIsBetter: true })).toEqual({ text: "0%", arrow: "flat", good: null });
  });
});

describe("waitingLabel", () => {
  const now = new Date("2026-10-27T10:00:00Z");
  it("uses the largest whole unit", () => {
    expect(waitingLabel("2026-10-25T10:00:00Z", now)).toBe("2 days");
    expect(waitingLabel("2026-10-27T05:00:00Z", now)).toBe("5 hours");
    expect(waitingLabel("2026-10-27T09:59:00Z", now)).toBe("1 minute");
    expect(waitingLabel("2026-10-27T09:59:40Z", now)).toBe("under a minute");
  });

  it("is null when the date is missing or unreadable", () => {
    expect(waitingLabel(null, now)).toBeNull();
    expect(waitingLabel(undefined, now)).toBeNull();
    expect(waitingLabel("garbage", now)).toBeNull();
  });
});

describe("trend windows", () => {
  const day = (i: number) => ({ period: `d${String(i).padStart(2, "0")}`, amount: i, orders: 1 });
  const previousSeries = Array.from({ length: 30 }, (_, i) => day(i));
  const series = Array.from({ length: 30 }, (_, i) => day(30 + i));

  it("windowTotals sums revenue and orders", () => {
    expect(windowTotals([{ amount: 10, orders: 1 }, { amount: 5, orders: 2 }])).toEqual({ amount: 15, orders: 3 });
  });

  it("30 days is the whole series against the whole previous series", () => {
    const { current, previous } = sliceTrend({ series, previousSeries }, 30);
    expect(current).toEqual(series);
    expect(previous).toEqual(previousSeries);
  });

  it("7 days is the last week against the week before it", () => {
    const { current, previous } = sliceTrend({ series, previousSeries }, 7);
    expect(current.map((p) => p.period)).toEqual(series.slice(-7).map((p) => p.period));
    expect(previous.map((p) => p.period)).toEqual(series.slice(-14, -7).map((p) => p.period));
  });

  it("copes with a short history", () => {
    const { current, previous } = sliceTrend({ series: series.slice(-3), previousSeries: [] }, 7);
    expect(current).toHaveLength(3);
    expect(previous).toEqual([]);
  });
});

describe("compactMoney", () => {
  it("shortens thousands and millions", () => {
    expect(compactMoney(12400)).toBe("$12.4k");
    expect(compactMoney(12000)).toBe("$12k");
    expect(compactMoney(950)).toBe("$950");
    expect(compactMoney(2_500_000)).toBe("$2.5m");
  });
});

describe("sparklinePoints", () => {
  it("draws nothing for fewer than two values", () => {
    expect(sparklinePoints([5], 120, 28)).toBe("");
    expect(sparklinePoints([], 120, 28)).toBe("");
  });

  it("a flat series is a horizontal line in the middle", () => {
    const ys = sparklinePoints([1, 1, 1], 120, 28).split(" ").map((pair) => pair.split(",")[1]);
    expect(new Set(ys).size).toBe(1);
    expect(Number(ys[0])).toBe(14);
  });

  it("higher values sit higher (smaller y) and the line spans the width", () => {
    const pairs = sparklinePoints([0, 10], 120, 28).split(" ").map((pair) => pair.split(",").map(Number));
    expect(pairs[0][0]).toBe(0);
    expect(pairs[1][0]).toBe(120);
    expect(pairs[1][1]).toBeLessThan(pairs[0][1]);
  });
});
