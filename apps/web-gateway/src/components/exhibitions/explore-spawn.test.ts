import { describe, expect, it } from "vitest";
import type { Artwork, ExhibitionPlacement, ExhibitionSceneDocument } from "@atelier/contracts";
import type { PlacedArtwork } from "@/components/spatial/exhibition/ExhibitionLiveScene";
import { resolveFocusSpawn, shouldAutoEnter, spawnFacingPlacement } from "./explore-spawn";

const placement = (overrides: Partial<ExhibitionPlacement> = {}): ExhibitionPlacement => ({
  id: "p1",
  exhibitionId: "e1",
  artworkId: "a1",
  positionX: 1,
  positionY: 1.5,
  positionZ: 3,
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
  scale: 1,
  createdAt: "",
  updatedAt: "",
  ...overrides
});

const scene = { walls: [{ id: "w1", levelId: "L2" }] } as unknown as ExhibitionSceneDocument;

describe("spawnFacingPlacement", () => {
  it.each([
    [0, [1, 5], 0],
    [90, [3, 3], Math.PI / 2],
    [180, [1, 1], Math.PI],
    [270, [-1, 3], (3 * Math.PI) / 2]
  ])("rotation %i", (ry, pos, yaw) => {
    const s = spawnFacingPlacement(placement({ rotationY: ry }), scene, "L1");
    expect(s.position[0]).toBeCloseTo(pos[0] as number);
    expect(s.position[1]).toBeCloseTo(pos[1] as number);
    expect(s.cameraYaw).toBeCloseTo(yaw as number);
    expect(s.cameraHeight).toBe(1.6);
    // camera forward (-sin yaw, -cos yaw) points from spawn to the artwork
    const fx = -Math.sin(s.cameraYaw!);
    const fz = -Math.cos(s.cameraYaw!);
    expect(s.position[0] + 2 * fx).toBeCloseTo(1);
    expect(s.position[1] + 2 * fz).toBeCloseTo(3);
  });

  it("takes the level from the wall, then the fallback, then empty", () => {
    expect(spawnFacingPlacement(placement({ wallId: "w1" }), scene, "L1").levelId).toBe("L2");
    expect(spawnFacingPlacement(placement({ wallId: "nope" }), scene, "L1").levelId).toBe("L1");
    expect(spawnFacingPlacement(placement(), undefined, undefined).levelId).toBe("");
  });
});

describe("resolveFocusSpawn", () => {
  const placed = [{ placement: placement(), artwork: { id: "a1" } as Artwork }] as PlacedArtwork[];

  it("returns undefined for missing, unknown or malformed ids", () => {
    expect(resolveFocusSpawn(placed, undefined, scene, "L1")).toBeUndefined();
    expect(resolveFocusSpawn(placed, "zzz", scene, "L1")).toBeUndefined();
    expect(resolveFocusSpawn(placed, "'; drop table--", scene, "L1")).toBeUndefined();
  });

  it("returns the spawn for a placed artwork", () => {
    expect(resolveFocusSpawn(placed, "a1", scene, "L1")).toEqual(spawnFacingPlacement(placement(), scene, "L1"));
  });
});

describe("shouldAutoEnter", () => {
  const spawn = { levelId: "l1", position: [0, 0] as [number, number], cameraHeight: 1.6, cameraYaw: 0 };

  it("enters at once for a resolved ?artwork= deep link or the stage door's ?enter=1", () => {
    expect(shouldAutoEnter(spawn, undefined)).toBe(true);
    expect(shouldAutoEnter(undefined, "1")).toBe(true);
    expect(shouldAutoEnter(spawn, "1")).toBe(true);
  });

  it("otherwise shows the landing page (an unknown artwork, no param, or another enter value)", () => {
    expect(shouldAutoEnter(undefined, undefined)).toBe(false);
    expect(shouldAutoEnter(undefined, "0")).toBe(false);
    expect(shouldAutoEnter(undefined, ["1", "1"])).toBe(false);
  });
});
