import { describe, expect, it } from "vitest";
import { lightAtWallPoint } from "./light-placement";

describe("wall light placement", () => {
  it("places the point light above and in front of the selected wall point", () => {
    const wall = { id: "wall", start: [-3, 0] as [number, number], end: [3, 0] as [number, number], height: 4, thickness: 0.2, inwardNormal: [0, 1] as [number, number] };
    const light = lightAtWallPoint(wall, [wall], [1, 5.5, 0], 4);
    expect(light).toEqual({ position: [1, 1.95, 0.8] });
  });
});
