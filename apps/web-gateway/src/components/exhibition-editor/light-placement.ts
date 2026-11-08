import { Euler, Quaternion, Vector3 } from "three";
import type { SceneWall } from "@atelier/contracts";
import { wallInwardNormal } from "./wall-placement-geometry";

/** Position the light above and in front of the selected wall point, aimed back at it. */
export function lightAtWallPoint(wall: SceneWall, walls: SceneWall[], point: [number, number, number], elevation: number) {
  const normal = wallInwardNormal(wall, walls);
  const position: [number, number, number] = [Math.max(-25, Math.min(25, point[0] + normal[0] * 0.8)), Math.max(0, Math.min(20, point[1] - elevation + 0.45)), Math.max(-25, Math.min(25, point[2] + normal[1] * 0.8))];
  const target = new Vector3(point[0], point[1] - elevation, point[2]);
  const direction = target.sub(new Vector3(...position)).normalize();
  const euler = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), direction));
  return { position, rotation: [euler.x, euler.y, euler.z] as [number, number, number] };
}
