import { distanceToStair } from "./exhibition-stairs.ts";
import type { ExhibitionSceneDocument, ExhibitionViewerSpawn } from "./index.ts";

export const VIEWER_RADIUS = 0.35;

export function getViewerSpawnError(scene: ExhibitionSceneDocument, spawn = scene.viewerSpawn): string | null {
  if (!spawn) return null;
  const level = scene.levels.find((level) => level.id === spawn.levelId);
  if (!level) return "Choose a floor for Viewer Start.";
  const [x, z] = spawn.position;
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > level.floor.width / 2 - VIEWER_RADIUS || Math.abs(z) > level.floor.depth / 2 - VIEWER_RADIUS) return "Place Viewer Start inside the floor boundary.";
  for (const wall of scene.walls.filter((wall) => wall.levelId === level.id)) {
    const dx = wall.end[0] - wall.start[0];
    const dz = wall.end[1] - wall.start[1];
    const lengthSquared = dx * dx + dz * dz;
    const along = lengthSquared ? Math.max(0, Math.min(1, ((x - wall.start[0]) * dx + (z - wall.start[1]) * dz) / lengthSquared)) : 0;
    if (Math.hypot(x - wall.start[0] - along * dx, z - wall.start[1] - along * dz) < VIEWER_RADIUS + wall.thickness / 2) return "Move Viewer Start away from the wall.";
  }
  if (scene.stairs?.some((stair) => (stair.levelId === level.id || stair.toLevelId === level.id) && distanceToStair(stair, [x, z]) < VIEWER_RADIUS)) return "Move Viewer Start away from stairs and floor openings.";
  return null;
}

export function resolveViewerSpawn(scene: ExhibitionSceneDocument): ExhibitionViewerSpawn | undefined {
  if (scene.viewerSpawn && !getViewerSpawnError(scene)) return scene.viewerSpawn;
  const level = scene.levels.find((level) => level.id === scene.viewerSpawn?.levelId)
    ?? scene.levels.find((level) => level.id === scene.activeLevelId) ?? scene.levels[0];
  if (!level) return undefined;
  const spawn: ExhibitionViewerSpawn = { levelId: level.id, position: [0, 2.5] };
  if (!getViewerSpawnError(scene, spawn)) return spawn;
  // ponytail: scan the 50m workspace on a 0.5m grid; use a navigation mesh for larger spaces.
  const candidates: [number, number][] = [];
  const halfDepth = Math.min(25, level.floor.depth / 2);
  const halfWidth = Math.min(25, level.floor.width / 2);
  for (let z = -halfDepth + 0.5; z < halfDepth; z += 0.5) {
    for (let x = -halfWidth + 0.5; x < halfWidth; x += 0.5) candidates.push([x, z]);
  }
  candidates.sort(([ax, az], [bx, bz]) => ax * ax + (az - 2.5) ** 2 - bx * bx - (bz - 2.5) ** 2);
  const position = candidates.find((position) => !getViewerSpawnError(scene, { ...spawn, position }));
  return position ? { ...spawn, position } : undefined;
}
