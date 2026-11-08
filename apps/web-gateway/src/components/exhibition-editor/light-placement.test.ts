import { describe, expect, it } from "vitest";
import { Euler, Vector3 } from "three";
import { lightAtWallPoint } from "./light-placement";

describe("wall light placement", () => {
  it("places the lamp in front of the wall and aims at the selected artwork point", () => {
    const wall = { id: "wall", start: [-3, 0] as [number, number], end: [3, 0] as [number, number], height: 4, thickness: 0.2, inwardNormal: [0, 1] as [number, number] };
    const light = lightAtWallPoint(wall, [wall], [1, 5.5, 0], 4);
    expect(light.position).toEqual([1, 1.95, 0.8]);
    const beam = new Vector3(0, 0, -1).applyEuler(new Euler(...light.rotation));
    const towardClickedPoint = new Vector3(1, 1.5, 0).sub(new Vector3(...light.position)).normalize();
    expect(beam.dot(towardClickedPoint)).toBeCloseTo(1, 6);
  });
});
