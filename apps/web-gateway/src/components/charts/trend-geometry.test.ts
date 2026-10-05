import { describe, expect, it } from "vitest";
import { axisLabel, columnMetrics, emphasis, labelIndexes, nextIndex, niceCeil, peakIndex, tickIndexes, yTicks } from "./trend-geometry";

describe("niceCeil", () => {
  it("rounds a maximum up to a clean axis ceiling", () => {
    expect(niceCeil(4860)).toBe(5000);
    expect(niceCeil(12)).toBe(20);
    expect(niceCeil(2300)).toBe(2500);
    expect(niceCeil(1000)).toBe(1000);
  });
  it("is 1 for zero or negative input", () => {
    expect(niceCeil(0)).toBe(1);
    expect(niceCeil(-5)).toBe(1);
  });
});

describe("yTicks", () => {
  it("gives the baseline, the middle and the ceiling", () => expect(yTicks(4860)).toEqual([0, 2500, 5000]));
});

describe("axisLabel", () => {
  it("writes compact money for the y axis", () => {
    expect(axisLabel(0, "USD")).toBe("$0");
    expect(axisLabel(2500, "USD")).toBe("$2.5K");
    expect(axisLabel(5000, "USD")).toBe("$5K");
  });
});

describe("tickIndexes", () => {
  it("always keeps the first and last and respects the maximum", () => {
    const ticks = tickIndexes(31);
    expect(ticks[0]).toBe(0);
    expect(ticks[ticks.length - 1]).toBe(30);
    expect(ticks.length).toBeLessThanOrEqual(8);
  });
  it("handles one point and fewer points than the maximum", () => {
    expect(tickIndexes(1)).toEqual([0]);
    expect(tickIndexes(4)).toEqual([0, 1, 2, 3]);
  });
  it("honours a smaller maximum for narrow charts", () => {
    expect(tickIndexes(31, 4).length).toBeLessThanOrEqual(4);
  });
});

describe("peakIndex", () => {
  it("finds the largest value, first one on a tie, 0 when empty or all zero", () => {
    expect(peakIndex([1, 9, 3])).toBe(1);
    expect(peakIndex([5, 5])).toBe(0);
    expect(peakIndex([0, 0])).toBe(0);
    expect(peakIndex([])).toBe(0);
  });
});

describe("emphasis", () => {
  it("emphasises the peak at rest, and the hovered bar while hovering", () => {
    expect(emphasis(2, null, 1)).toBe("normal");
    expect(emphasis(1, null, 1)).toBe("peak");
    expect(emphasis(2, 0, 1)).toBe("dim");
    expect(emphasis(0, 0, 1)).toBe("active");
    expect(emphasis(1, 0, 1)).toBe("dim");
  });
});

describe("labelIndexes", () => {
  it("labels the peak and the latest bar when they are far enough apart", () => {
    expect(labelIndexes([0, 5, 0, 0, 0, 3])).toEqual([1, 5]);
  });
  it("drops the latest label when it would sit next to the peak", () => {
    expect(labelIndexes([0, 5, 3])).toEqual([1]);
  });
  it("never labels a zero bar", () => {
    expect(labelIndexes([0, 0, 0])).toEqual([]);
    expect(labelIndexes([4, 0, 0, 0, 0])).toEqual([0]);
  });
});

describe("columnMetrics", () => {
  it("uses a 4px gap and 3px minimum bars for a handful of bars", () => {
    expect(columnMetrics(4, 640)).toEqual({ gap: 4, minWidth: 3 });
    expect(columnMetrics(30, 640)).toEqual({ gap: 4, minWidth: 3 });
  });
  it("shrinks gap and minimum so 90 bars fit a phone-width plot", () => {
    const { gap, minWidth } = columnMetrics(90, 237);
    expect(gap).toBe(0);
    expect(minWidth).toBeGreaterThan(2);
    expect(90 * minWidth + gap * 89).toBeLessThanOrEqual(237.001);
  });
  it("keeps 3px bars when 90 bars have room", () => {
    expect(columnMetrics(90, 640).minWidth).toBe(3);
  });
  it("never goes below 1px even when there are more bars than pixels", () => {
    expect(columnMetrics(400, 237).minWidth).toBe(1);
  });
  it("copes with a zero measured width", () => {
    expect(columnMetrics(10, 0).minWidth).toBe(1);
  });
});

describe("nextIndex", () => {
  it("moves right and left, clamped at the ends", () => {
    expect(nextIndex("ArrowRight", null, 5)).toBe(0);
    expect(nextIndex("ArrowRight", 2, 5)).toBe(3);
    expect(nextIndex("ArrowRight", 4, 5)).toBe(4);
    expect(nextIndex("ArrowLeft", null, 5)).toBe(4);
    expect(nextIndex("ArrowLeft", 2, 5)).toBe(1);
    expect(nextIndex("ArrowLeft", 0, 5)).toBe(0);
  });
  it("jumps with Home and End and clears with Escape", () => {
    expect(nextIndex("Home", 3, 5)).toBe(0);
    expect(nextIndex("End", 1, 5)).toBe(4);
    expect(nextIndex("Escape", 3, 5)).toBeNull();
  });
  it("ignores other keys and empty charts", () => {
    expect(nextIndex("a", 1, 5)).toBeUndefined();
    expect(nextIndex("ArrowRight", null, 0)).toBeUndefined();
  });
});
