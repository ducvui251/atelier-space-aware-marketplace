import { expect, it } from "vitest";
import { Vector3 } from "three";
import { rankNearestLights } from "./light-pool";

const at = (x: number, z: number) => ({ id: `${x},${z}`, target: new Vector3(x, 1.5, z) });
const eye = new Vector3(0, 1.6, 0), forward = new Vector3(0, 0, -1);

it("ranks lights ahead before equally near lights behind", () => {
  expect(rankNearestLights([at(0, 3), at(0, -3)], eye, forward).map((r) => r.item.id)).toEqual(["0,-3", "0,3"]);
});

it("drops lights beyond 15 m and caps the count", () => {
  const many = Array.from({ length: 12 }, (_, i) => at(0, -(i + 1)));
  expect(rankNearestLights([...many, at(0, -16)], eye, forward)).toHaveLength(8);
  expect(rankNearestLights([at(0, -16)], eye, forward)).toEqual([]);
});

it("honours a custom limit", () => {
  expect(rankNearestLights([at(0, -1), at(0, -2), at(0, -3)], eye, forward, { limit: 2 }).map((r) => r.item.id)).toEqual(["0,-1", "0,-2"]);
});
