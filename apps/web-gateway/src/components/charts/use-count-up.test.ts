import { describe, expect, it } from "vitest";
import { countUpValue } from "./use-count-up";

describe("countUpValue", () => {
  it("climbs between 0 and the target while animating", () => {
    const mid = countUpValue(1000, 0.5, false);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1000);
  });
  it("lands exactly on the target at the end", () => expect(countUpValue(1000, 1, false)).toBe(1000));
  it("starts at zero", () => expect(countUpValue(1000, 0, false)).toBe(0));
  it("jumps straight to the target under reduced motion", () => expect(countUpValue(1000, 0.1, true)).toBe(1000));
  it("keeps cents for fractional targets", () => expect(countUpValue(14955.53, 1, false)).toBe(14955.53));
});
