// Pure decisions for the 3D viewer's input and HUD. No React or three imports so they can be unit tested.

export type WallSegment = { start: [number, number]; end: [number, number]; thickness?: number };
/** A walk the Player should perform; `yaw` (radians) is applied and `onArrive` is called once on arrival. */
export type WalkRequest = { x: number; z: number; yaw?: number; onArrive?: () => void };
type XZ = { x: number; z: number };
export type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };

const CLICK_MAX_MOVE_PX = 4;
const PITCH_LIMIT = (70 * Math.PI) / 180;
const WALL_PULLBACK_M = 0.1;
const VIEW_DISTANCE_M = 1.8;
const CENTRED_ENOUGH_M = 0.5;

/** R3F reports `event.delta`, the pixels between pointer-down and the click; a drag that ends on a mesh must not count as a click on it. */
export function isClickDelta(deltaPx: number): boolean {
  return deltaPx < CLICK_MAX_MOVE_PX;
}

const LOOK_RADIANS_PER_PX = 0.004;

/** New camera yaw/pitch after a drag of (dx, dy) pixels, mouse-look style: dragging right turns the view right, dragging down looks down. */
export function dragLook(look: { yaw: number; pitch: number }, dx: number, dy: number): { yaw: number; pitch: number } {
  return { yaw: look.yaw - dx * LOOK_RADIANS_PER_PX, pitch: clampPitch(look.pitch - dy * LOOK_RADIANS_PER_PX) };
}

export function clampPitch(pitch: number): number {
  return Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch));
}

/** Fraction along `from -> to` where it crosses the wall, or null if it does not. */
function crossing(from: XZ, to: XZ, wall: WallSegment): number | null {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const wx = wall.end[0] - wall.start[0];
  const wz = wall.end[1] - wall.start[1];
  const denom = dx * wz - dz * wx;
  if (Math.abs(denom) < 1e-9) return null;
  const sx = wall.start[0] - from.x;
  const sz = wall.start[1] - from.z;
  const t = (sx * wz - sz * wx) / denom;
  const u = (sx * dz - sz * dx) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

/**
 * Where a click on the floor should send the visitor: clamped to the room and stopped just short
 * of the first wall in the way.
 * ponytail: straight line only, no path-finding around walls; add a navigation grid if rooms get mazes.
 */
export function resolveWalkTarget(from: XZ, to: XZ, limits: { bounds: Bounds; walls: WallSegment[]; radius?: number }): XZ {
  const target = {
    x: Math.max(limits.bounds.minX, Math.min(limits.bounds.maxX, to.x)),
    z: Math.max(limits.bounds.minZ, Math.min(limits.bounds.maxZ, to.z)),
  };
  const length = Math.hypot(target.x - from.x, target.z - from.z);
  if (length === 0) return target;
  // Stop where the visitor's body (radius) plus half the wall thickness would touch the wall, measured
  // straight out from the wall, so the camera never ends up inside the wall or clipped by its face.
  let stop = Infinity;
  for (const wall of limits.walls) {
    const t = crossing(from, target, wall);
    if (t === null) continue;
    const clearance = Math.max(WALL_PULLBACK_M, (limits.radius ?? 0) + (wall.thickness ?? 0) / 2);
    const sine = Math.abs(((target.x - from.x) * (wall.end[1] - wall.start[1]) - (target.z - from.z) * (wall.end[0] - wall.start[0])) / (length * Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1])));
    stop = Math.min(stop, t * length - clearance / Math.max(sine, 0.05));
  }
  if (stop === Infinity) return target;
  const fraction = Math.max(0, stop) / length;
  return { x: from.x + (target.x - from.x) * fraction, z: from.z + (target.z - from.z) * fraction };
}

/**
 * Where a visitor's centre may stand, from the room's real wall faces (placementSurfaces): a pre-made
 * model's outer box is wider than its walls, so bounding by the box lets visitors walk through the walls.
 * Null when the room does not have walls on both axes (the caller falls back to the model's size).
 */
export function walkBoundsFromSurfaces(surfaces: readonly { center: readonly [number, number]; axis: "x" | "z" }[] | undefined, radius: number): Bounds | null {
  if (!surfaces) return null;
  const xs = surfaces.filter((surface) => surface.axis === "z").map((surface) => surface.center[0]); // walls running along z stand at a fixed x
  const zs = surfaces.filter((surface) => surface.axis === "x").map((surface) => surface.center[1]);
  if (xs.length < 2 || zs.length < 2) return null;
  const bounds = { minX: Math.min(...xs) + radius, maxX: Math.max(...xs) - radius, minZ: Math.min(...zs) + radius, maxZ: Math.max(...zs) - radius };
  return bounds.minX < bounds.maxX && bounds.minZ < bounds.maxZ ? bounds : null;
}

/**
 * A pre-made model's walls are not scene walls, so its wall faces (placementSurfaces, the same
 * segments the editor snaps art to) are what keeps visitors from walking through them.
 * ponytail: only faces that hold art are known; walls without placement surfaces still need mesh collision.
 */
export function surfaceWalls(surfaces: readonly { center: readonly [number, number]; width: number; axis: "x" | "z"; angleRadians?: number }[] | undefined): WallSegment[] {
  return (surfaces ?? []).map(({ center, width, axis, angleRadians }) => {
    const angle = angleRadians ?? (axis === "x" ? 0 : Math.PI / 2);
    const dx = (width / 2) * Math.cos(angle);
    const dz = (width / 2) * Math.sin(angle);
    return { start: [center[0] - dx, center[1] - dz], end: [center[0] + dx, center[1] + dz], thickness: 0 };
  });
}

function distanceToWall(point: XZ, wall: WallSegment): number {
  const wx = wall.end[0] - wall.start[0];
  const wz = wall.end[1] - wall.start[1];
  const lengthSquared = wx * wx + wz * wz;
  const along = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - wall.start[0]) * wx + (point.z - wall.start[1]) * wz) / lengthSquared));
  return Math.hypot(point.x - wall.start[0] - along * wx, point.z - wall.start[1] - along * wz);
}

/**
 * One frame of walking with walls: x and z are tried separately so the visitor slides along a wall
 * instead of stopping dead. A step is refused when it ends inside a wall's clearance (radius plus half
 * its thickness) and is closer than before, so someone already too close can still step away. A step
 * that crosses a wall is refused too: a slow frame's long step could otherwise land beyond it.
 */
export function moveWithWalls(pos: XZ, step: { dx: number; dz: number }, walls: WallSegment[], radius: number): XZ {
  const blocked = (next: XZ, from: XZ) => walls.some((wall) => {
    if ((crossing(from, next, wall) ?? 0) > 0) return true; // 0: starting on the wall line, may still step off
    const distance = distanceToWall(next, wall);
    return distance < radius + (wall.thickness ?? 0) / 2 && distance < distanceToWall(from, wall);
  });
  let current = pos;
  const tryX = { x: pos.x + step.dx, z: pos.z };
  if (!blocked(tryX, current)) current = tryX;
  const tryZ = { x: current.x, z: current.z + step.dz };
  if (!blocked(tryZ, current)) current = tryZ;
  return current;
}

/** A click on a work opens it unless the viewer is paused; in immersive mode the click that captures the mouse must not also pick the work at screen centre. */
export function canSelectWork(state: { paused: boolean; immersive: boolean; locked: boolean }): boolean {
  return !state.paused && (!state.immersive || state.locked);
}

export function stepToward(pos: XZ, target: XZ, maxStep: number): XZ & { arrived: boolean } {
  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= maxStep) return { x: target.x, z: target.z, arrived: true };
  return { x: pos.x + (dx / distance) * maxStep, z: pos.z + (dz / distance) * maxStep, arrived: false };
}

/** Standing spot 1.8 m in front of a work (ArtworkMesh faces +z rotated by rotationY), and the camera yaw that looks at it. */
export function viewSpot(work: XZ & { rotationYDeg: number }, distance = VIEW_DISTANCE_M): XZ & { yaw: number } {
  const theta = (work.rotationYDeg * Math.PI) / 180;
  return { x: work.x + Math.sin(theta) * distance, z: work.z + Math.cos(theta) * distance, yaw: theta };
}

/** Camera yaw (forward is (-sin yaw, -cos yaw) in x,z) that faces the centre of the works, or undefined when there is nothing to face. */
export function initialYaw(from: XZ, works: XZ[]): number | undefined {
  if (!works.length) return undefined;
  const centre = { x: works.reduce((sum, work) => sum + work.x, 0) / works.length, z: works.reduce((sum, work) => sum + work.z, 0) / works.length };
  const dx = centre.x - from.x;
  const dz = centre.z - from.z;
  if (Math.hypot(dx, dz) < CENTRED_ENOUGH_M) return undefined;
  return Math.atan2(-dx, -dz);
}

export function hintText(coarsePointer: boolean, immersive = false): string {
  if (immersive) return "Click to capture the mouse · Esc to release";
  return coarsePointer
    ? "Drag to look · Tap the floor to move · Tap a work to read about it"
    : "Drag to look · Click the floor to move · W A S D also work";
}

/**
 * The largest rectangle with the image's own shape that fits inside the catalog box. Catalog sizes
 * (cm) often do not match the photo's shape (scrolls and albums include their mounts), so stretching
 * the photo to the box distorts it; fitting keeps it true. An unknown or unusable aspect keeps the box.
 */
export function fitWithin(box: { w: number; h: number }, imageAspect: number): { w: number; h: number } {
  if (!Number.isFinite(imageAspect) || imageAspect <= 0) return box;
  return imageAspect >= box.w / box.h ? { w: box.w, h: box.w / imageAspect } : { w: box.h * imageAspect, h: box.h };
}

/**
 * How many failed downloads should stop the viewer. A failed artwork photo is not one of them: that
 * work hangs as a plain colour panel (see ArtworkMesh), and one bad image must not lock out the room.
 */
export function countFatalLoadErrors(urls: readonly string[]): number {
  return urls.filter((url) => !url.startsWith("/_next/image") && !url.startsWith("/img/")).length;
}

/** The line under the progress ring while an exhibition loads. */
export function loadingMessage(state: { failed: boolean; complete: boolean; active: boolean; loaded: number; total: number }): string {
  if (state.failed) return "Some exhibition assets could not load.";
  if (state.complete) return "Your exhibition is ready";
  if (state.active && state.total > 0) return `Loading ${state.loaded} of ${state.total} files…`;
  return state.active ? "Bringing the space and artwork into focus…" : "Preparing your first view…";
}

export function availabilityLabel(availability: "available" | "reserved" | "sold"): string | null {
  if (availability === "available") return null;
  return availability === "reserved" ? "Reserved" : "Sold";
}
