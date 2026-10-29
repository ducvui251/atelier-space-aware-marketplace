import { describe, expect, it } from "vitest";
import { GALLERY_ARTWORK_SLOTS } from "@atelier/contracts";
import { Vector3 } from "three";
import { artworkLightLayout, hasStackedArtworks } from "./artwork-light-layout";

describe("gallery artwork light placement", () => {
  it("replaces a lower fixture only when its head would cover the painting above", () => {
    const lower = { center: [0, 1, 0] as const, width: 1, height: 1, normal: [0, 1] as const };
    const upper = { ...lower, center: [0, 2.2, 0] as const };
    expect(hasStackedArtworks(lower, [lower, upper])).toBe(true);
    expect(hasStackedArtworks(upper, [lower, upper])).toBe(false);
    const spaced = { ...upper, center: [0, 3.5, 0] as const };
    expect(hasStackedArtworks(lower, [lower, spaced])).toBe(false);
  });

  it("retains fixtures beside offset artwork and artwork on another wall", () => {
    const lower = { center: [0, 1, 0] as const, width: 1, height: 1, normal: [0, 1] as const };
    const beside = { ...lower, center: [1.5, 2.2, 0] as const };
    const otherWall = { ...lower, center: [0, 2.2, 1] as const };
    expect(hasStackedArtworks(lower, [lower, beside, otherWall])).toBe(false);
  });
  it("mounts every Round Gallery fixture above its frame and inside the room", () => {
    for (const slot of GALLERY_ARTWORK_SLOTS["vr-gallery-round-baked"]) {
      const layout = artworkLightLayout(slot);
      expect(layout.position.y).toBeGreaterThan(slot.center[1] + slot.height / 2);
      const offset = layout.position.clone().sub(layout.target);
      expect(offset.dot(new Vector3(slot.normal[0], 0, slot.normal[1]))).toBeGreaterThan(0.6);
      expect(layout.target.toArray()).toEqual(slot.center);
      expect(layout.distance).toBeGreaterThan(layout.position.distanceTo(layout.target));
    }
  });

  it("keeps fixtures upright on imported canvases with flipped rotations and elevated floors", () => {
    const slot = { center: [2, 1.5, 3] as const, width: 1, height: 1.4, normal: [-1, 0] as const, rotation: [180, 90, 180] as const };
    const layout = artworkLightLayout(slot, 4);
    expect(layout.target.y).toBe(5.5);
    expect(layout.position.y).toBeGreaterThan(6.2);
    expect(layout.position.x).toBeLessThan(2);
    expect(layout.mount.x).toBeCloseTo(1.94);
  });
});
