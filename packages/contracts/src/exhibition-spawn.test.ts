import { describe, expect, it } from "vitest";
import { ExhibitionSceneDocumentSchema } from "./v1.ts";
import { getViewerSpawnError, resolveViewerSpawn } from "./exhibition-spawn.ts";
import type { ExhibitionSceneDocument } from "./index.ts";

const scene: ExhibitionSceneDocument = {
  version: 1, activeLevelId: "ground", walls: [],
  levels: [
    { id: "ground", name: "Ground", elevation: 0, floor: { width: 50, depth: 50 } },
    { id: "upper", name: "Upper", elevation: 4, floor: { width: 50, depth: 50 } },
  ],
};

describe("viewer start", () => {
  it("round-trips an off-centre spawn and orientation on its own floor", () => {
    const spawn = { levelId: "upper", position: [17, -12] as [number, number], cameraHeight: 1.8, cameraYaw: 1.2, cameraPitch: -0.1, cameraRoll: 0 };
    const parsed = ExhibitionSceneDocumentSchema.parse({ ...scene, viewerSpawn: spawn });
    expect(parsed.viewerSpawn).toEqual(spawn);
    expect(resolveViewerSpawn(parsed)).toEqual(spawn);
    expect(getViewerSpawnError(parsed)).toBeNull();
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...scene, viewerSpawn: { ...spawn, levelId: "missing" } }).success).toBe(false);
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...scene, viewerSpawn: { ...spawn, position: [NaN, 0] } }).success).toBe(false);
  });

  it("rejects wall overlap, wall endpoints, and starts beyond the floor edge", () => {
    const room = { ...scene, walls: [{ id: "wall", levelId: "ground", start: [10, -15] as [number, number], end: [10, -5] as [number, number], height: 3, thickness: 0.2 }] };
    expect(getViewerSpawnError(room, { levelId: "ground", position: [10.4, -10] })).toMatch(/wall/);
    expect(getViewerSpawnError(room, { levelId: "ground", position: [10, -4.7] })).toMatch(/wall/);
    expect(getViewerSpawnError(room, { levelId: "ground", position: [11, -10] })).toBeNull();
    expect(getViewerSpawnError(room, { levelId: "ground", position: [24.9, 0] })).toMatch(/floor boundary/);
    expect(getViewerSpawnError(room, { levelId: "upper", position: [10, -10] })).toBeNull();
  });

  it("finds a clear fallback when the legacy start is blocked", () => {
    const room = { ...scene, walls: [{ id: "wall", levelId: "ground", start: [-5, 2.5] as [number, number], end: [5, 2.5] as [number, number], height: 3, thickness: 0.2 }] };
    const spawn = resolveViewerSpawn(room)!;
    expect(spawn.position).not.toEqual([0, 2.5]);
    expect(getViewerSpawnError(room, spawn)).toBeNull();
    expect(resolveViewerSpawn(scene)?.position).toEqual([0, 2.5]);
  });
});
