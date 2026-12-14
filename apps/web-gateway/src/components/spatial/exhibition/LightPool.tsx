"use client";

import { useMemo, useRef, type MutableRefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { Object3D, Vector3, type Camera, type SpotLight } from "three";

/** Position and settings for one pooled spotlight. */
export interface PooledLight { position: Vector3; target: Vector3; angle?: number; distance: number; intensity: number; color?: string }

const DEFAULT_COLOR = "#ffe0ae";
const UPDATE_SECONDS = 0.15;

/**
 * A fixed number of always-mounted lights, re-placed at whatever `select` returns.
 * The scene's light count never depends on which lamps are switched on, so switching
 * one never makes three.js recompile every lit material. Unused slots sit at intensity 0.
 * Bumping `version` applies a change on the next frame instead of the next update tick.
 */
export function LightPool({ size, select, penumbra = 0.75, version, name }: { size: number; select: (camera: Camera, direction: Vector3) => PooledLight[]; penumbra?: number; version?: MutableRefObject<number>; name: string }) {
  const targets = useMemo(() => Array.from({ length: size }, () => new Object3D()), [size]);
  const lights = useRef<(SpotLight | null)[]>([]);
  const lastUpdate = useRef(-Infinity);
  const lastVersion = useRef(-1);
  const direction = useMemo(() => new Vector3(), []);
  useFrame(({ camera, clock }) => {
    const changed = version !== undefined && version.current !== lastVersion.current;
    if (!changed && clock.elapsedTime - lastUpdate.current < UPDATE_SECONDS) return;
    lastUpdate.current = clock.elapsedTime;
    if (version) lastVersion.current = version.current;
    camera.getWorldDirection(direction);
    const chosen = select(camera, direction);
    lights.current.forEach((light, index) => {
      if (!light) return;
      const pooled = chosen[index];
      light.intensity = pooled ? pooled.intensity : 0;
      if (!pooled) return;
      light.position.copy(pooled.position);
      light.distance = pooled.distance;
      light.color.set(pooled.color ?? DEFAULT_COLOR);
      if (pooled.angle !== undefined) light.angle = pooled.angle;
      targets[index].position.copy(pooled.target);
      targets[index].updateMatrixWorld();
    });
  });
  if (!size) return null;
  return <group name={name}>
    {targets.map((target, index) => <group key={index}>
      <primitive object={target} />
      <spotLight ref={(light) => { lights.current[index] = light; }} target={target} color={DEFAULT_COLOR} intensity={0} penumbra={penumbra} decay={2} castShadow={false} />
    </group>)}
  </group>;
}
