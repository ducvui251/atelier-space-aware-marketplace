import type { ExhibitionSceneDocument, ExhibitionSceneStair } from "./index.ts";
import { VIEWER_RADIUS } from "./exhibition-spawn.ts";
import { deriveRoofLoops } from "./exhibition-roof.ts";

type Point = [number, number];
export const STAIR_WIDTH = 1.1;
export const LEGACY_STAIR_RISE = 3.2;
export type StairScene = Pick<ExhibitionSceneDocument, "levels" | "walls" | "stairs" | "viewerSpawn">;

export function stairLocalRoute(stair: ExhibitionSceneStair): Point[] {
  const side = stair.type.endsWith("left") ? -1 : 1;
  if (stair.type === "straight") return [[0, -2], [0, 2]];
  if (stair.type.startsWith("l-")) return [[0, -2], [0, 0.4], [side * 2, 0.4]];
  return [[-side * 0.65, -2], [-side * 0.65, 0.6], [side * 0.65, 0.6], [side * 0.65, -2]];
}

export function stairWorldPoint(stair: ExhibitionSceneStair, point: Point): Point {
  const angle = stair.rotationY ?? 0, cos = Math.cos(angle), sin = Math.sin(angle);
  return [stair.position[0] + point[0] * cos + point[1] * sin, stair.position[1] + point[1] * cos - point[0] * sin];
}

export function stairRoute(stair: ExhibitionSceneStair): Point[] {
  return stairLocalRoute(stair).map((point) => stairWorldPoint(stair, point));
}

/** Exact mitered corridor outline, including turns; XZ AABBs are insufficient. */
export function stairFootprint(stair: ExhibitionSceneStair, clearance = 0): Point[] {
  const points = stairLocalRoute(stair), half = STAIR_WIDTH / 2 + clearance;
  const normals = points.slice(1).map((end, index) => {
    const start = points[index], length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    return [-(end[1] - start[1]) / length, (end[0] - start[0]) / length] as Point;
  });
  const edge = (side: number) => points.map((point, index): Point => {
    const before = normals[Math.max(0, index - 1)], after = normals[Math.min(index, normals.length - 1)];
    const denominator = 1 + before[0] * after[0] + before[1] * after[1];
    return stairWorldPoint(stair, [point[0] + side * half * (before[0] + after[0]) / denominator, point[1] + side * half * (before[1] + after[1]) / denominator]);
  });
  return [...edge(1), ...edge(-1).reverse()];
}

export function pointInPolygon(point: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function segmentDistance(point: Point, start: Point, end: Point): number {
  const dx = end[0] - start[0], dz = end[1] - start[1], squared = dx * dx + dz * dz;
  const t = squared ? Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dz) / squared)) : 0;
  return Math.hypot(point[0] - start[0] - t * dx, point[1] - start[1] - t * dz);
}

function intersects(a: Point, b: Point, c: Point, d: Point): boolean {
  const cross = (p: Point, q: Point, r: Point) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
}

function polygonsOverlap(a: Point[], b: Point[]): boolean {
  return a.some((point) => pointInPolygon(point, b)) || b.some((point) => pointInPolygon(point, a)) || a.some((point, i) => b.some((other, j) => intersects(point, a[(i + 1) % a.length], other, b[(j + 1) % b.length])));
}

export function distanceToStair(stair: ExhibitionSceneStair, point: Point): number {
  const polygon = stairFootprint(stair);
  return pointInPolygon(point, polygon) ? 0 : Math.min(...polygon.map((start, index) => segmentDistance(point, start, polygon[(index + 1) % polygon.length])));
}

export function stairConnection(scene: StairScene, stair: ExhibitionSceneStair) {
  const from = scene.levels.find((level) => level.id === stair.levelId);
  const to = scene.levels.find((level) => level.id === stair.toLevelId);
  if (!from || !to || to.elevation <= from.elevation || scene.levels.some((level) => level.elevation > from.elevation && level.elevation < to.elevation)) return null;
  return { from, to, rise: to.elevation - from.elevation };
}

/** Distance along the stair and signed projection at either entrance, in metres. */
export function projectStair(stair: ExhibitionSceneStair, point: Point) {
  const route = stairRoute(stair);
  let length = 0, best = { distance: Infinity, progress: 0, length: 0, point: route[0] };
  for (let index = 0; index < route.length - 1; index++) {
    const start = route[index], end = route[index + 1], dx = end[0] - start[0], dz = end[1] - start[1], span = Math.hypot(dx, dz);
    const raw = ((point[0] - start[0]) * dx + (point[1] - start[1]) * dz) / span;
    const along = Math.max(0, Math.min(span, raw));
    const closest: Point = [start[0] + dx * along / span, start[1] + dz * along / span];
    const distance = Math.hypot(point[0] - closest[0], point[1] - closest[1]);
    if (distance < best.distance) best = { distance, progress: length + (index === 0 && raw < 0 || index === route.length - 2 && raw > span ? raw : along), length: 0, point: closest };
    length += span;
  }
  return { ...best, length };
}

export function getStairPlacementError(scene: StairScene, stair: ExhibitionSceneStair): string | null {
  const from = scene.levels.find((level) => level.id === stair.levelId);
  if (!from) return "Choose a source floor for the stairs.";
  if (!stair.position.every(Number.isFinite) || !Number.isFinite(stair.rotationY ?? 0)) return "Stair coordinates must be finite.";
  const connection = stairConnection(scene, stair);
  if (stair.toLevelId && !connection) return "Connect stairs to the next higher floor.";
  const footprint = stairFootprint(stair), route = stairRoute(stair);
  const first = route[0], last = route.at(-1)!;
  const landing = (point: Point, other: Point): Point => {
    const length = Math.hypot(point[0] - other[0], point[1] - other[1]);
    return [point[0] + (point[0] - other[0]) / length * (VIEWER_RADIUS + 0.1), point[1] + (point[1] - other[1]) / length * (VIEWER_RADIUS + 0.1)];
  };
  const entrances = [landing(first, route[1]), landing(last, route[route.length - 2])];
  const levels = connection ? [connection.from, connection.to] : [from];
  const loops = deriveRoofLoops(scene);
  for (const level of levels) {
    if ([...footprint, ...entrances].some(([x, z]) => Math.abs(x) + VIEWER_RADIUS > level.floor.width / 2 || Math.abs(z) + VIEWER_RADIUS > level.floor.depth / 2)) return "Keep the complete stair and both landings inside the floor.";
    const rooms = loops.filter((loop) => loop.levelId === level.id);
    if (rooms.length && !rooms.some((room) => [...footprint, ...entrances].every((point) => pointInPolygon(point, room.points)))) return "Keep stairs and landings inside one enclosed room on each floor.";
    for (const wall of scene.walls.filter((wall) => wall.levelId === level.id)) {
      const clearance = wall.thickness / 2 + VIEWER_RADIUS;
      if (pointInPolygon(wall.start, footprint) || pointInPolygon(wall.end, footprint) || footprint.some((point, index) => intersects(point, footprint[(index + 1) % footprint.length], wall.start, wall.end) || segmentDistance(point, wall.start, wall.end) < clearance || segmentDistance(wall.start, point, footprint[(index + 1) % footprint.length]) < clearance || segmentDistance(wall.end, point, footprint[(index + 1) % footprint.length]) < clearance) || entrances.some((point) => segmentDistance(point, wall.start, wall.end) < clearance)) return "Move stairs and their landings away from walls and openings.";
    }
    for (const other of scene.stairs ?? []) {
      if (other.id === stair.id || other.levelId !== level.id && other.toLevelId !== level.id) continue;
      if (polygonsOverlap(footprint, stairFootprint(other)) || footprint.some((point) => distanceToStair(other, point) < VIEWER_RADIUS) || stairFootprint(other).some((point) => distanceToStair(stair, point) < VIEWER_RADIUS) || entrances.some((point) => distanceToStair(other, point) < VIEWER_RADIUS)) return "Stairs must not overlap another stair or block its landing.";
    }
    if (scene.viewerSpawn?.levelId === level.id && distanceToStair(stair, scene.viewerSpawn.position) < VIEWER_RADIUS) return "Move stairs away from Viewer Start.";
  }
  return null;
}

/** Unchanged legacy decorative stairs remain readable/editable in saved scenes. */
export function getSceneStairPlacementError(scene: StairScene, previous?: StairScene): string | null {
  for (const stair of scene.stairs ?? []) {
    const old = previous?.stairs?.find((item) => item.id === stair.id);
    if (!stair.toLevelId && old && JSON.stringify(old) === JSON.stringify(stair)) continue;
    const error = getStairPlacementError(scene, stair);
    if (error) return error;
  }
  return null;
}
