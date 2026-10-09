import { describe, expect, it } from "vitest";
import { shot } from "./stage-math";
import type { ArchBox } from "./stage-rooms";

const home: ArchBox = { cx: 0.5, cy: 0.445, w: 0.14, h: 0.39 };
const offCentre: ArchBox = { cx: 0.505, cy: 0.47, w: 0.1, h: 0.3 };
const ticks = Array.from({ length: 101 }, (_, i) => i / 100);

describe("shot", () => {
  it("is the identity shot at t=0", () => {
    const s = shot(home, 0);
    expect(s.scale).toBe(1);
    expect(s.translateXPct).toBeCloseTo(0, 9);
    expect(s.translateYPct).toBeCloseTo(0, 9);
    expect(s.wallOpacity).toBe(1);
    expect(s.bloom).toBe(0);
  });

  it("fills the frame height and centres the arch at the end of the dolly (t=.78)", () => {
    for (const a of [home, offCentre]) {
      const s = shot(a, 0.78);
      expect(s.scale).toBeCloseTo(1 / a.h, 9);
      expect(s.translateXPct).toBeCloseTo((0.5 - a.cx) * 100, 9);
      expect(s.translateYPct).toBeCloseTo((0.5 - a.cy) * 100, 9);
    }
  });

  it("never scales down, and holds still after the dolly", () => {
    for (let i = 1; i < ticks.length; i++) expect(shot(home, ticks[i]).scale).toBeGreaterThanOrEqual(shot(home, ticks[i - 1]).scale);
    for (const t of ticks.filter((t) => t >= 0.78)) expect(shot(home, t).scale).toBeCloseTo(1 / home.h, 9);
  });

  it("keeps the wall opaque until the dissolve starts and drops it to 0 at t=1", () => {
    for (const t of ticks.filter((t) => t <= 0.5)) expect(shot(home, t).wallOpacity).toBe(1);
    expect(shot(home, 1).wallOpacity).toBe(0);
  });

  it("blooms mid-walk and is dark again at both ends", () => {
    expect(shot(home, 0).bloom).toBe(0);
    expect(shot(home, 0.5).bloom).toBeGreaterThan(0);
    expect(shot(home, 1).bloom).toBe(0);
  });

  it("without an inner room keeps the wall and drops the bloom", () => {
    for (const t of ticks) {
      const s = shot(home, t, { hasInner: false });
      expect(s.wallOpacity).toBe(1);
      expect(s.bloom).toBe(0);
    }
  });

  it("grows the bloom from 10% to 70%", () => {
    expect(shot(home, 0).bloomSizePct).toBe(10);
    expect(shot(home, 0.78).bloomSizePct).toBeCloseTo(70, 9);
  });

  it("settles from 1.035 during the dolly to exactly 1 on arrival", () => {
    expect(shot(home, 0).settle).toBeCloseTo(1.035, 9);
    expect(shot(home, 0.78).settle).toBeCloseTo(1.035, 9);
    for (let i = 1; i < ticks.length; i++) expect(shot(home, ticks[i]).settle).toBeLessThanOrEqual(shot(home, ticks[i - 1]).settle);
    expect(shot(home, 1).settle).toBe(1);
  });

  it("clamps t to 0..1", () => {
    expect(shot(home, -0.5)).toEqual(shot(home, 0));
    expect(shot(home, 1.5)).toEqual(shot(home, 1));
  });
});

describe("shot as a rush (one hop of a fast jump over several rooms)", () => {
  const arch = { cx: 0.5, cy: 0.47, w: 0.1, h: 0.3 };
  const at = (t: number, g: number, n: number) => shot(arch, t, { rush: { g, n } });

  it("is sharp in the first and the last room and heavily blurred in between", () => {
    expect(at(0, 0, 3).blurPx).toBe(0); // leaving the first room
    expect(at(1, 1, 3).blurPx).toBe(0); // arriving in the last
    expect(at(0.5, 0.5, 3).blurPx).toBe(22); // the middle of the jump: nothing readable
    expect(at(0.5, 1 / 3, 3).blurPx).toBe(22);
    expect(at(0.5, 0.25, 3).blurPx).toBeGreaterThan(0);
    expect(at(0.5, 0.25, 3).blurPx).toBeLessThan(22);
    expect(at(0.5, 0.5, 2).blurPx).toBe(22); // two hops: the one room in between is at the seam of the jump, fully blurred
  });

  it("moves at a constant rate and never settles", () => {
    expect(at(0.5, 0.5, 3).settle).toBe(1);
    expect(shot(arch, 0.5).blurPx).toBe(0); // a calm hop is never blurred
    const z = (t: number) => Math.log(at(t, t, 3).scale) / Math.log(1 / arch.h);
    expect(z(0.3) - z(0.15)).toBeCloseTo(z(0.6) - z(0.45), 9);
    expect(z(0.9)).toBeCloseTo(1, 9);
    expect(z(1)).toBeCloseTo(1, 9);
  });
});
