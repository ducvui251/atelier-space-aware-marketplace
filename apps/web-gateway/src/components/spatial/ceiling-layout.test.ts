import { expect, it } from "vitest";
import { ceilingRuns } from "./ceiling-layout";

it("splits fixtures around the empty area of a concave room", () => {
  const polygon: [number, number][] = [[0, 0], [6, 0], [6, 6], [4, 6], [4, 2], [2, 2], [2, 6], [0, 6]];
  expect(ceilingRuns(polygon, 0, 0.5)).toEqual([
    { start: [0.1, 3], end: [1.9, 3] },
    { start: [4.1, 3], end: [5.9, 3] },
  ]);
});

it("clips runs to rotated room walls", () => {
  expect(ceilingRuns([[0, -4], [4, 0], [0, 4], [-4, 0]], 0, 0.5)).toEqual([{ start: [-3.9, 0], end: [3.9, 0] }]);
});

it("supports rectangles with extra collinear wall endpoints", () => {
  expect(ceilingRuns([[0, 0], [2, 0], [4, 0], [4, 4], [0, 4]], 1, 0.5)).toEqual([{ start: [2, 0.1], end: [2, 3.9] }]);
});

it("skips invalid and too narrow runs", () => {
  expect(ceilingRuns([], 0, 0.5)).toEqual([]);
  expect(ceilingRuns([[0, 0], [0.2, 0], [0.2, 2], [0, 2]], 0, 0.5)).toEqual([]);
});
