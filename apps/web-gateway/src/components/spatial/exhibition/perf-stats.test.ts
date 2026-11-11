import { expect, it } from "vitest";
import { isPerfProbeEnabled, summarizeFrames } from "./perf-stats";

it("summarizes frame deltas", () => {
  expect(summarizeFrames([10, 20, 30, 40, 100])).toEqual({ frames: 5, p50: 30, p95: 100, max: 100, longFrames: 1 });
});

it("returns zeros for no frames", () => {
  expect(summarizeFrames([])).toEqual({ frames: 0, p50: 0, p95: 0, max: 0, longFrames: 0 });
});

it("enables the probe only with perf=1", () => {
  expect(isPerfProbeEnabled("?perf=1")).toBe(true);
  expect(isPerfProbeEnabled("?x=2&perf=1")).toBe(true);
  expect(isPerfProbeEnabled("")).toBe(false);
  expect(isPerfProbeEnabled("?perf=0")).toBe(false);
});
