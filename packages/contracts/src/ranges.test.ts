import { describe, expect, it } from "vitest";
import { MAX_ANALYTICS_RANGE_DAYS, isRangeWithinDays } from "./ranges.ts";

describe("isRangeWithinDays", () => {
  it("accepts a single day and a normal 90 day range", () => {
    expect(isRangeWithinDays("2026-10-01", "2026-10-01", 800)).toBe(true);
    expect(isRangeWithinDays("2026-07-08", "2026-10-05", 800)).toBe(true);
  });
  it("counts both ends: exactly the maximum is fine, one more is not", () => {
    expect(isRangeWithinDays("2026-01-01", "2026-01-10", 10)).toBe(true);
    expect(isRangeWithinDays("2026-01-01", "2026-01-11", 10)).toBe(false);
  });
  it("rejects an inverted range and a century-wide one", () => {
    expect(isRangeWithinDays("2026-10-05", "2026-10-01", 800)).toBe(false);
    expect(isRangeWithinDays("1900-01-01", "2026-10-05", MAX_ANALYTICS_RANGE_DAYS)).toBe(false);
  });
  it("rejects dates it cannot read", () => {
    expect(isRangeWithinDays("nope", "2026-10-05", 800)).toBe(false);
  });
});
