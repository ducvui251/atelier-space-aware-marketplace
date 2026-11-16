import type { GalleryArtworkSlot } from "@atelier/contracts";

export type SlotAuditViewName = "front" | "oblique";

const OBLIQUE_DEGREES = 35;
/** How much of the wall around the slot stays in frame, so a misplaced frame is still visible. */
const FRAME_MARGIN = 1.6;
/** Everything nearer than this to the slot (benches, the opposite wall) is clipped away. */
const CLEAR_DEPTH_METERS = 0.6;

/** A camera that frames one gallery slot, for screenshotting it against the room model. */
export function slotAuditView(slot: GalleryArtworkSlot, view: SlotAuditViewName, fovDegrees: number, aspect: number) {
  const viewHeightMeters = FRAME_MARGIN * Math.max(slot.height, slot.width / aspect);
  const distance = viewHeightMeters / 2 / Math.tan(fovDegrees * Math.PI / 360);
  const turn = view === "oblique" ? OBLIQUE_DEGREES * Math.PI / 180 : 0;
  const [nx, nz] = slot.normal;
  // Turned about +Y: x' = x cos + z sin, z' = -x sin + z cos.
  const dx = nx * Math.cos(turn) + nz * Math.sin(turn);
  const dz = -nx * Math.sin(turn) + nz * Math.cos(turn);
  const [cx, cy, cz] = slot.center;
  return {
    position: [cx + dx * distance, cy, cz + dz * distance] as [number, number, number],
    target: [cx, cy, cz] as [number, number, number],
    near: Math.max(0.05, distance - CLEAR_DEPTH_METERS),
    viewHeightMeters,
  };
}
