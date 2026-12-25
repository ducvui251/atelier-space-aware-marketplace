import { Vector3 } from "three";

const offset = new Vector3();

/**
 * Picks which lights get one of a fixed number of real GPU lights: the nearest within
 * `maxDistanceSq` (15 m by default), with lights behind the viewer ranked as if 5× farther.
 */
export function rankNearestLights<T extends { target: Vector3 }>(items: T[], cameraPosition: Vector3, cameraDirection: Vector3, { maxDistanceSq = 225, limit = 8 }: { maxDistanceSq?: number; limit?: number } = {}): { item: T; distanceSq: number }[] {
  return items.map((item) => {
    offset.copy(item.target).sub(cameraPosition);
    const distanceSq = offset.lengthSq();
    return { item, distanceSq, priority: distanceSq * (offset.normalize().dot(cameraDirection) > 0 ? 1 : 5) };
  }).filter((entry) => entry.distanceSq < maxDistanceSq)
    .sort((a, b) => a.priority - b.priority)
    .slice(0, limit)
    .map(({ item, distanceSq }) => ({ item, distanceSq }));
}
