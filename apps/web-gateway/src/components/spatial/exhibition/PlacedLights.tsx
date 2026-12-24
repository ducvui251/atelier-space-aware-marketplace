"use client";

import { useMemo } from "react";
import { Object3D, Vector3 } from "three";
import { DEFAULT_SPOTLIGHT_BEAM_WIDTH, type ExhibitionSceneLight, type ExhibitionSceneLevel } from "@atelier/contracts";
import type { ThreeEvent } from "@react-three/fiber";

export function spotlightHalfAngle(beamWidth = DEFAULT_SPOTLIGHT_BEAM_WIDTH) {
  return beamWidth * Math.PI / 360;
}

/** World positions: relative to their level, so moving floors keeps the lights aligned. */
export function worldPlacedLights(lights: ExhibitionSceneLight[], levels: ExhibitionSceneLevel[]) {
  return lights.flatMap((light) => {
    const level = levels.find((item) => item.id === light.levelId);
    if (!level) return [];
    const position = new Vector3(light.position[0], level.elevation + light.position[1], light.position[2]);
    const target = new Object3D();
    target.position.copy(position).add(new Vector3(...(light.direction ?? [0, -1, 0])));
    return [{ light, position, target }];
  });
}

/** Placed spotlights have selectable markers in the editor. */
export function PlacedLights({ lights = [], levels = [], editor = false, onSelect, on = true, intensityScale = 1 }: { lights?: ExhibitionSceneLight[]; levels?: ExhibitionSceneLevel[]; editor?: boolean; onSelect?: (id: string) => void; on?: boolean; intensityScale?: number }) {
  const world = useMemo(() => worldPlacedLights(lights, levels), [lights, levels]);
  return <group name="Placed exhibition lights">
    {/* A selectable marker keeps the press, so the floor or wall behind it cannot place something on the same click. */}
    {editor ? world.map(({ light, position }) => <mesh key={light.id} name="Light source marker" position={position} onPointerDown={onSelect ? (event: ThreeEvent<PointerEvent>) => { if (event.button === 0 && !event.altKey) event.stopPropagation(); } : undefined} onClick={(event: ThreeEvent<MouseEvent>) => {
      if (event.button !== 0 || event.altKey || event.delta > 2 || !onSelect) return;
      event.stopPropagation();
      onSelect(light.id);
    }}><sphereGeometry args={[0.12, 12, 8]} /><meshBasicMaterial color="#38bdf8" /></mesh>) : null}
    {world.map(({ light, position, target }) => (
      <group key={light.id}>
        <primitive object={target} />
        <spotLight position={position} target={target} angle={spotlightHalfAngle(light.beamWidth)} penumbra={0.4} color={light.color} intensity={on ? light.intensity * intensityScale : 0} distance={light.distance} decay={2} castShadow={false} />
      </group>
    ))}
  </group>;
}
