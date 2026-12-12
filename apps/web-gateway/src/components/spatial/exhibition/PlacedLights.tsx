"use client";

import { useMemo } from "react";
import { Vector3 } from "three";
import type { ExhibitionSceneLight, ExhibitionSceneLevel } from "@atelier/contracts";
import type { ThreeEvent } from "@react-three/fiber";
import { rankNearestLights } from "./light-pool";
import { LightPool, type PooledLight } from "./LightPool";

/** Real GPU point lights shared by all placed lights. */
const POINT_POOL_SIZE = 8;

/** `target` is where the pool ranks the light by; a point light lights around itself. */
export interface WorldPlacedLight { light: ExhibitionSceneLight; position: Vector3; target: Vector3 }

/** World positions: relative to their level, so moving floors keeps the lights aligned. */
export function worldPlacedLights(lights: ExhibitionSceneLight[], levels: ExhibitionSceneLevel[]): WorldPlacedLight[] {
  return lights.flatMap((light) => {
    const level = levels.find((item) => item.id === light.levelId);
    if (!level) return [];
    const position = new Vector3(light.position[0], level.elevation + light.position[1], light.position[2]);
    return [{ light, position, target: position }];
  });
}

/**
 * The pool's slots go to the nearest lights (ahead of the camera first), with no distance cut:
 * placed lights can reach 30 m and the editor orbits far away, so a light that fits the pool is
 * always lit. Only when there are more lights than slots do the farthest go dark.
 */
export function poolPlacedLights(entries: WorldPlacedLight[], cameraPosition: Vector3, cameraDirection: Vector3, limit: number): PooledLight[] {
  return rankNearestLights(entries, cameraPosition, cameraDirection, { limit, maxDistanceSq: Infinity }).map(({ item }) => ({
    position: item.position, target: item.position, distance: item.light.distance, intensity: item.light.intensity, color: item.light.color,
  }));
}

/** Placed lights are invisible, always-on point sources; the editor shows a selectable marker for each. */
export function PlacedLights({ lights = [], levels = [], editor = false, onSelect, on = true }: { lights?: ExhibitionSceneLight[]; levels?: ExhibitionSceneLevel[]; editor?: boolean; onSelect?: (id: string) => void; on?: boolean }) {
  const world = useMemo(() => worldPlacedLights(lights, levels), [lights, levels]);
  return <group name="Placed exhibition lights">
    {/* A selectable marker keeps the press, so the floor or wall behind it cannot place something on the same click. */}
    {editor ? world.map(({ light, position }) => <mesh key={light.id} name="Light source marker" position={position} onPointerDown={onSelect ? (event: ThreeEvent<PointerEvent>) => { if (event.button === 0 && !event.altKey) event.stopPropagation(); } : undefined} onClick={(event: ThreeEvent<MouseEvent>) => {
      if (event.delta > 2 || !onSelect) return;
      event.stopPropagation();
      onSelect(light.id);
    }}><sphereGeometry args={[0.12, 12, 8]} /><meshBasicMaterial color="#38bdf8" /></mesh>) : null}
    <LightPool name="Placed point lights" kind="point" size={Math.min(POINT_POOL_SIZE, world.length)}
      select={(camera, direction) => on ? poolPlacedLights(world, camera.position, direction, POINT_POOL_SIZE) : []} />
  </group>;
}
