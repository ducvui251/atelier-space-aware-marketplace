import { distanceToStair, getStairPlacementError, projectStair, stairConnection, STAIR_WIDTH, VIEWER_RADIUS, type ExhibitionSceneDocument } from "@atelier/contracts";
import { collisionWallsForDoors } from "../door-geometry";
import { moveWithWalls, type WallSegment } from "./viewer-input";

export interface StairNavigationPosition {
  x: number;
  z: number;
  levelId: string;
  elevation: number;
  stairId?: string;
}

/** One collision policy for keyboard and click-to-move; no obstacle route finding. `modelWalls` belong to a pre-made room model, which sits on the first level. */
export function createStairNavigation(scene: ExhibitionSceneDocument, openDoorIds: ReadonlySet<string> = new Set(), modelWalls: WallSegment[] = []) {
  const stairs = scene.stairs ?? [];
  const connections = new Map(stairs.flatMap((stair) => {
    const connection = stairConnection(scene, stair);
    return connection && !getStairPlacementError(scene, stair) ? [[stair.id, connection] as const] : [];
  }));
  const walls = new Map<string, WallSegment[]>(scene.levels.map((level, index) => [level.id, [...collisionWallsForDoors(scene.walls.filter((wall) => wall.levelId === level.id), scene.doors, openDoorIds) ?? [], ...index === 0 ? modelWalls : []]]));
  const floorAllows = (levelId: string, x: number, z: number) => {
    const level = scene.levels.find((level) => level.id === levelId);
    if (!level || Math.abs(x) > level.floor.width / 2 - VIEWER_RADIUS || Math.abs(z) > level.floor.depth / 2 - VIEWER_RADIUS) return false;
    return true;
  };

  function surface(current: StairNavigationPosition, x: number, z: number): StairNavigationPosition | null {
    if (current.stairId) {
      const stair = stairs.find((stair) => stair.id === current.stairId), connection = connections.get(current.stairId);
      if (!stair || !connection) return null;
      const projection = projectStair(stair, [x, z]);
      if (projection.distance > STAIR_WIDTH / 2 - VIEWER_RADIUS && projection.progress >= 0 && projection.progress <= projection.length) return null;
      if (projection.progress < 0) return floorAllows(connection.from.id, x, z) ? { x, z, levelId: connection.from.id, elevation: connection.from.elevation } : null;
      if (projection.progress > projection.length) return floorAllows(connection.to.id, x, z) ? { x, z, levelId: connection.to.id, elevation: connection.to.elevation } : null;
      return { x, z, levelId: current.levelId, stairId: stair.id, elevation: connection.from.elevation + connection.rise * projection.progress / projection.length };
    }
    if (!floorAllows(current.levelId, x, z)) return null;
    for (const stair of stairs) {
      if (stair.levelId !== current.levelId && stair.toLevelId !== current.levelId || distanceToStair(stair, [x, z]) >= VIEWER_RADIUS) continue;
      const connection = connections.get(stair.id);
      if (!connection) {
        if (distanceToStair(stair, [x, z]) < distanceToStair(stair, [current.x, current.z])) return null;
        continue;
      }
      const projection = projectStair(stair, [x, z]), before = projectStair(stair, [current.x, current.z]);
      const enteringBottom = current.levelId === connection.from.id && before.progress <= 0 && projection.progress >= 0 && projection.progress < 0.15;
      const enteringTop = current.levelId === connection.to.id && before.progress >= projection.length && projection.progress <= projection.length && projection.progress > projection.length - 0.15;
      if ((enteringBottom || enteringTop) && projection.distance <= STAIR_WIDTH / 2 - VIEWER_RADIUS) return { x, z, levelId: current.levelId, stairId: stair.id, elevation: connection.from.elevation + connection.rise * projection.progress / projection.length };
      // Approach a landing freely, but refuse side entry and upper-floor falls.
      if (projection.progress < 0 || projection.progress > projection.length) continue;
      if (distanceToStair(stair, [x, z]) < distanceToStair(stair, [current.x, current.z]) || distanceToStair(stair, [x, z]) === 0) return null;
    }
    return { ...current, x, z };
  }

  return (position: StairNavigationPosition, delta: { dx: number; dz: number }): StairNavigationPosition => {
    if (!Number.isFinite(delta.dx) || !Number.isFinite(delta.dz)) return position;
    let current = position;
    // Substeps prevent skipped landings and wall tunnelling on slow frames/reduced-motion clicks.
    const count = Math.max(1, Math.ceil(Math.max(Math.abs(delta.dx), Math.abs(delta.dz)) / 0.05));
    for (let index = 0; index < count; index++) {
      for (const [dx, dz] of [[delta.dx / count, 0], [0, delta.dz / count]]) {
        const moved = moveWithWalls(current, { dx, dz }, walls.get(current.levelId) ?? [], VIEWER_RADIUS);
        const next = surface(current, moved.x, moved.z);
        if (next) current = next;
      }
    }
    return current;
  };
}
