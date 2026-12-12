import { Vector3 } from "three";
import type { GalleryArtworkSlot } from "@atelier/contracts";

export type ArtworkLightingMode = "fixture" | "source";

/** Use source-only only when this fixture would obscure a canvas above it. */
export function hasStackedArtworks(slot: GalleryArtworkSlot, others: readonly GalleryArtworkSlot[]) {
  const normal = new Vector3(slot.normal[0], 0, slot.normal[1]).normalize();
  const tangent = new Vector3(normal.z, 0, -normal.x);
  const fixtureHeight = artworkLightLayout(slot).position.y;
  const clearance = 0.18;
  return others.some(other => {
    if (other === slot) return false;
    const facing = new Vector3(other.normal[0], 0, other.normal[1]).normalize();
    const offset = new Vector3(...other.center).sub(new Vector3(...slot.center));
    return normal.dot(facing) > 0.96 && Math.abs(offset.dot(normal)) < 0.18
      && offset.y > 0.15
      && Math.abs(offset.dot(tangent)) < other.width / 2 + clearance
      && fixtureHeight + clearance > other.center[1] - other.height / 2
      && fixtureHeight - clearance < other.center[1] + other.height / 2;
  });
}

export function artworkLightLayout(slot: GalleryArtworkSlot, elevation = 0) {
  // Use world up: some imported canvases have 180-degree X/Z rotations.
  const target = new Vector3(...slot.center).add(new Vector3(0, elevation, 0));
  const normal = new Vector3(slot.normal[0], 0, slot.normal[1]).normalize();
  const lift = slot.height / 2 + 0.45;
  const reach = Math.max(0.65, Math.min(1.2, slot.height * 0.5));
  const position = target.clone().addScaledVector(normal, reach).add(new Vector3(0, lift, 0));
  const mount = target.clone().addScaledVector(normal, 0.06).add(new Vector3(0, lift, 0));
  const distance = position.distanceTo(target);
  // Include the frame and a soft pool on the wall around it.
  const angle = Math.min(Math.PI / 3, Math.max(0.55, Math.atan2(Math.hypot(slot.width, slot.height) * 0.75, distance)));
  return { position, target, mount, angle, distance: distance + 2, intensity: Math.min(12, 3.5 * distance * distance) };
}
