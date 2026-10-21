import { describe, expect, it } from "vitest";
import { getExhibitionRoomOption } from "@/components/exhibitions/exhibition-room-options";
import { moveWithWalls, resolveWalkTarget, surfaceWalls, type WallSegment } from "./viewer-input";

// Attempts to get the visitor (radius 0.35) through a wall, for the "walks through walls" report.
const R = 0.35;
const bounds = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
const walkFrames = (from: { x: number; z: number }, step: { dx: number; dz: number }, walls: WallSegment[], frames: number) => {
  let pos = from;
  for (let i = 0; i < frames; i++) pos = moveWithWalls(pos, step, walls, R);
  return pos;
};

describe("wall clipping", () => {
  const thin: WallSegment = { start: [-5, 0], end: [5, 0], thickness: 0.01 }; // editor allows any positive thickness

  it("one long frame (low fps) cannot jump a thin wall", () => {
    expect(moveWithWalls({ x: 0, z: 1 }, { dx: 0, dz: -2 }, [thin], R).z).toBeGreaterThan(0);
  });

  it("a long diagonal frame cannot jump a thin wall either", () => {
    const moved = moveWithWalls({ x: 0, z: 0.5 }, { dx: 1.5, dz: -1.5 }, [thin], R);
    expect(moved.z).toBeGreaterThan(0);
  });

  it("a click behind an L corner stops before both walls", () => {
    const walls: WallSegment[] = [{ start: [0, 0], end: [4, 0], thickness: 0.15 }, { start: [0, 0], end: [0, 4], thickness: 0.15 }];
    const spot = resolveWalkTarget({ x: 2, z: 2 }, { x: -2, z: -2 }, { bounds, walls, radius: R });
    expect(spot.x).toBeGreaterThan(0);
    expect(spot.z).toBeGreaterThan(0);
  });

  it("a click exactly through the joint of two walls is still stopped", () => {
    const walls: WallSegment[] = [{ start: [-2, 0], end: [0, 0], thickness: 0.15 }, { start: [0, 0], end: [2, 0], thickness: 0.15 }];
    expect(resolveWalkTarget({ x: 0, z: 2 }, { x: 0, z: -2 }, { bounds, walls, radius: R }).z).toBeGreaterThan(0);
  });

  it("sliding along a wall into its corner never ends inside the other wall", () => {
    const walls: WallSegment[] = [{ start: [0, 0], end: [4, 0], thickness: 0.15 }, { start: [0, 0], end: [0, 4], thickness: 0.15 }];
    const end = walkFrames({ x: 2, z: 2 }, { dx: -0.3, dz: -0.3 }, walls, 40);
    expect(end.x).toBeGreaterThan(R);
    expect(end.z).toBeGreaterThan(R);
  });

  describe("pre-made room models (their walls are not scene walls)", () => {
    // Richard's Art Gallery: two rotundas joined by a corridor. Rotunda 0 is centred near (-10.65, -1.40), radius 3.94.
    const walls = surfaceWalls(getExhibitionRoomOption("richards-art-gallery")?.placementSurfaces);
    const centre = { x: -10.65, z: -1.4 };

    it("a click outside the rotunda stops inside its curved wall", () => {
      const spot = resolveWalkTarget(centre, { x: -10.65, z: 4.5 }, { bounds, walls, radius: R });
      expect(spot.z).toBeLessThan(-1.4 + 3.94 - R + 0.01);
    });

    it("walking (W) out of the rotunda stops at its curved wall", () => {
      expect(walkFrames(centre, { dx: 0, dz: 0.05 }, walls, 200).z).toBeLessThan(-1.4 + 3.94 - R + 0.01);
    });

    it("the corridor openings stay walkable", () => {
      expect(walkFrames(centre, { dx: 0.05, dz: 0 }, walls, 200).x).toBeGreaterThan(-6); // east, into the corridor
    });
  });
});
