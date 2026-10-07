import { describe, expect, it } from "vitest";
import { GALLERY_ARTWORK_SLOTS, gallerySlotTransform, type SceneWall } from "@atelier/contracts";
import { wallInwardNormal, wallTransformFor, wallPlacementAtPoint } from "./wall-placement-geometry";

function wall(id: string, start: [number, number], end: [number, number], thickness = 0.2): SceneWall {
  return { id, start, end, height: 3.2, thickness };
}

describe("wall placement geometry", () => {
  it("hangs artwork at the clicked wall position with floor-relative height", () => {
    const walls = [wall("front", [0, -2], [4, -2]), wall("back", [0, 2], [4, 2])];
    expect(wallPlacementAtPoint(walls[0], [3, 5.25, -2], 1, 4, walls)).toEqual({ wallId: "front", positionX: 3, positionY: 1.25, positionZ: -1.8, rotationY: 0 });
    expect(wallPlacementAtPoint(walls[0], [1, 20, -2], 1, 4, walls).positionY).toBeCloseTo(2.65);
    expect(wallPlacementAtPoint(walls[0], [1, 0, -2], 1, 4, walls).positionY).toBeCloseTo(0.55);
    expect(wallPlacementAtPoint(walls[1], [1, 5.5, 2], 1, 4, walls)).toMatchObject({ wallId: "back", positionX: 1, positionY: 1.5, positionZ: 1.8 });
  });
  it("places a frame on the inward face of a horizontal wall", () => {
    const walls = [
      wall("front", [0, -2], [4, -2]),
      wall("back", [0, 2], [4, 2]),
    ];

    expect(wallInwardNormal(walls[0], walls)).toEqual([0, 1]);
    expect(wallTransformFor(walls[0], 2, walls)).toEqual({
      positionX: 2,
      positionY: 1.6,
      positionZ: -1.8,
      rotationY: 0,
    });
  });

  it("follows angled wall endpoints and rotates the artwork toward the room", () => {
    const walls = [
      wall("diagonal", [0, 0], [3, 3]),
      wall("opposite", [0, 4], [3, 7]),
    ];
    const transform = wallTransformFor(walls[0], Math.sqrt(18) / 2, walls);

    expect(transform.positionX).toBeCloseTo(1.3586, 4);
    expect(transform.positionZ).toBeCloseTo(1.6414, 4);
    expect(transform.rotationY).toBeCloseTo(-45, 4);
  });
});


it("uses the original painting center regardless of the click or requested height", () => {
  const slot = GALLERY_ARTWORK_SLOTS["vr-gallery-house-baked"][0];
  const surface = wall("premade-vr-gallery-house-baked-0", [-4, 0], [4, 0]);
  expect(wallTransformFor(surface, 99, [surface])).toEqual(gallerySlotTransform(slot));
  expect(wallPlacementAtPoint(surface, [99, 99, 99], 12, 4, [surface])).toEqual({ wallId: surface.id, ...gallerySlotTransform(slot) });
});
