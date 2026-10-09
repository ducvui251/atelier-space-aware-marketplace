import { describe, expect, it } from "vitest";
import { stairRoute, stairWorldPoint, type ExhibitionSceneDocument, type ExhibitionSceneStair } from "@atelier/contracts";
import { createStairNavigation, type StairNavigationPosition } from "./stair-navigation";

const scene: ExhibitionSceneDocument = {
  version: 1, activeLevelId: "lower", walls: [],
  levels: [
    { id: "lower", name: "Lower", elevation: 2, floor: { width: 20, depth: 20 } },
    { id: "upper", name: "Upper", elevation: 6.2, floor: { width: 20, depth: 20 } },
  ],
};
const types: ExhibitionSceneStair["type"][] = ["straight", "l-left", "l-right", "u-left", "u-right"];

describe("stair movement", () => {
  it.each(types)("climbs and descends %s at its authored yaw and level elevations", (type) => {
    const stair: ExhibitionSceneStair = { id: "stairs", levelId: "lower", toLevelId: "upper", type, position: [2, 1], rotationY: Math.PI / 2 };
    const move = createStairNavigation({ ...scene, stairs: [stair] });
    const route = stairRoute(stair);
    const extend = (point: [number, number], other: [number, number]): [number, number] => {
      const length = Math.hypot(point[0] - other[0], point[1] - other[1]);
      return [point[0] + (point[0] - other[0]) / length * 0.6, point[1] + (point[1] - other[1]) / length * 0.6];
    };
    const bottom = extend(route[0], route[1]), top = extend(route.at(-1)!, route.at(-2)!);
    let position: StairNavigationPosition = { x: bottom[0], z: bottom[1], levelId: "lower", elevation: 2 };
    const go = (point: [number, number]) => { position = move(position, { dx: point[0] - position.x, dz: point[1] - position.z }); expect(position.x).toBeCloseTo(point[0], 6); expect(position.z).toBeCloseTo(point[1], 6); };
    for (const point of [...route, top]) go(point);
    expect(position).toMatchObject({ levelId: "upper", elevation: 6.2 });
    expect(position.stairId).toBeUndefined();
    for (const point of [...route].reverse()) go(point);
    go(bottom);
    expect(position).toMatchObject({ levelId: "lower", elevation: 2 });
  });

  it("rises continuously and blocks side entry and falls on either floor", () => {
    const stair: ExhibitionSceneStair = { id: "stairs", levelId: "lower", toLevelId: "upper", type: "straight", position: [0, 0] };
    const move = createStairNavigation({ ...scene, stairs: [stair] });
    const half = move({ x: 0, z: -3, levelId: "lower", elevation: 2 }, { dx: 0, dz: 3 });
    expect(half.elevation).toBeCloseTo(4.1);
    expect(half.stairId).toBe("stairs");
    const sideways = move(half, { dx: 5, dz: 0 });
    expect(sideways.x).toBeLessThanOrEqual(0.2);
    for (const levelId of ["lower", "upper"]) {
      const result = move({ x: 3, z: 0, levelId, elevation: levelId === "lower" ? 2 : 6.2 }, { dx: -3, dz: 0 });
      expect(result.x).toBeGreaterThanOrEqual(0.85);
      expect(result.stairId).toBeUndefined();
    }
  });

  it("treats decorative and invalid connections as obstacles, even for large clicks", () => {
    for (const toLevelId of [undefined, "missing"]) {
      const move = createStairNavigation({ ...scene, stairs: [{ id: "stairs", levelId: "lower", toLevelId, type: "straight", position: [0, 0] }] });
      const result = move({ x: 0, z: -3, levelId: "lower", elevation: 2 }, { dx: 0, dz: 6 });
      expect(result.z).toBeLessThanOrEqual(-2.35 + 1e-8);
      expect(result.elevation).toBe(2);
    }
  });

  it("uses each floor's walls and open door gaps", () => {
    const wall = { id: "wall", levelId: "upper", start: [-4, 0] as [number, number], end: [4, 0] as [number, number], height: 4, thickness: 0.15 };
    const room = { ...scene, walls: [wall], doors: [{ id: "door", levelId: "upper", wallId: "wall", type: "single" as const, along: 4 }] };
    const start = { x: 0, z: -1, levelId: "upper", elevation: 6.2 };
    expect(createStairNavigation(room)(start, { dx: 0, dz: 2 }).z).toBeLessThan(0);
    expect(createStairNavigation(room, new Set(["door"]))(start, { dx: 0, dz: 2 }).z).toBeCloseTo(1);
    expect(createStairNavigation(room)({ ...start, levelId: "lower", elevation: 2 }, { dx: 0, dz: 2 }).z).toBeCloseTo(1);
  });
});
