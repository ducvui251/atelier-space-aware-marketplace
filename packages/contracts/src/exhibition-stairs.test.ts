import { describe, expect, it } from "vitest";
import { ExhibitionSceneDocumentSchema } from "./v1.ts";
import { getSceneStairPlacementError, getStairPlacementError, stairConnection, stairFootprint, distanceToStair } from "./exhibition-stairs.ts";
import { getViewerSpawnError, resolveViewerSpawn } from "./exhibition-spawn.ts";
import type { ExhibitionSceneDocument, ExhibitionSceneStair } from "./index.ts";
const stair: ExhibitionSceneStair = { id: "stairs", levelId: "lower", toLevelId: "upper", type: "straight", position: [0, 0], rotationY: Math.PI / 2 };
const scene: ExhibitionSceneDocument = { version: 1, activeLevelId: "lower", walls: [], stairs: [stair], levels: [
  { id: "lower", name: "Lower", elevation: 0, floor: { width: 20, depth: 20 } },
  { id: "upper", name: "Upper", elevation: 4.2, floor: { width: 20, depth: 20 } },
] };
describe("shared stair rules", () => {
  it("round-trips connections and radians without changing legacy stairs", () => {
    const saved = ExhibitionSceneDocumentSchema.parse(JSON.parse(JSON.stringify(scene)));
    expect(saved.stairs).toEqual([stair]);
    expect(stairConnection(saved, saved.stairs![0])?.rise).toBe(4.2);
    expect(getSceneStairPlacementError(saved)).toBeNull();
    const legacy = { ...stair, toLevelId: undefined };
    expect(ExhibitionSceneDocumentSchema.parse({ ...scene, stairs: [legacy] }).stairs![0].toLevelId).toBeUndefined();
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...scene, stairs: [{ ...stair, toLevelId: "missing" }] }).success).toBe(false);
    expect(getStairPlacementError(scene, { ...stair, toLevelId: "lower" })).toMatch(/next higher/);
    expect(getStairPlacementError({ ...scene, levels: [...scene.levels, { ...scene.levels[0], id: "middle", elevation: 2 }] }, stair)).toMatch(/next higher/);
  });
  it("checks full rotated footprints and landings on both floors", () => {
    expect(getStairPlacementError(scene, { ...stair, position: [9, 0] })).toMatch(/inside the floor/);
    expect(getStairPlacementError({ ...scene, levels: [scene.levels[0], { ...scene.levels[1], floor: { width: 4, depth: 4 } }] }, stair)).toMatch(/inside the floor/);
    const wall = { id: "wall", levelId: "upper", start: [0, -4] as [number, number], end: [0, 4] as [number, number], height: 4, thickness: 0.15 };
    expect(getStairPlacementError({ ...scene, walls: [wall] }, stair)).toMatch(/walls/);
    expect(getStairPlacementError({ ...scene, stairs: [stair, { ...stair, id: "other", position: [0, 0.5] }] }, stair)).toMatch(/overlap/);
    expect(getStairPlacementError({ ...scene, stairs: [stair, { ...stair, id: "other", position: [0, 5] }] }, stair)).toBeNull();
  });
  it("preserves unchanged legacy decorative stairs while rejecting newly invalid placement", () => {
    const old = { ...scene, stairs: [{ ...stair, toLevelId: undefined, position: [10, 10] as [number, number] }] };
    expect(getSceneStairPlacementError(old, structuredClone(old))).toBeNull();
    expect(getSceneStairPlacementError(old)).toMatch(/inside the floor/);
  });
  it("keeps spawn out of stairs and upper-floor openings with a clear fallback", () => {
    for (const levelId of ["lower", "upper"]) expect(getViewerSpawnError(scene, { levelId, position: [0, 0] })).toMatch(/stairs/);
    const blocked = { ...scene, viewerSpawn: { levelId: "upper", position: [0, 0] as [number, number] } };
    expect(getViewerSpawnError(blocked, resolveViewerSpawn(blocked)!)).toBeNull();
  });
  it("uses a concave footprint for U stairs instead of their bounding rectangle", () => {
    const u = { ...stair, type: "u-right" as const, rotationY: 0 };
    expect(stairFootprint(u)).toHaveLength(8);
    expect(distanceToStair(u, [0, -1])).toBeCloseTo(0.1);
    expect(distanceToStair(u, [0.65, -1])).toBe(0);
  });
});
