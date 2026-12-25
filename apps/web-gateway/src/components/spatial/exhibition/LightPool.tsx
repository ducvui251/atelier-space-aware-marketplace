"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Object3D, Vector3, type Camera, type SpotLight } from "three";

/** Position and settings for one pooled spotlight. */
export interface PooledLight { position: Vector3; target: Vector3; angle?: number; distance: number; intensity: number; color?: string }

const DEFAULT_COLOR = "#ffe0ae";
const UPDATE_SECONDS = 0.15;
const FADE_SECONDS = 0.12;

/**
 * A fixed number of always-mounted lights, re-placed at whatever `select` returns.
 * The scene's light count never depends on which lamps are switched on, so switching
 * one never makes three.js recompile every lit material. Unused slots sit at intensity 0.
 */
export function LightPool({ size, select, penumbra = 0.75, name }: { size: number; select: (camera: Camera, direction: Vector3) => PooledLight[]; penumbra?: number; name: string }) {
  const targets = useMemo(() => Array.from({ length: size }, () => new Object3D()), [size]);
  const lights = useRef<(SpotLight | null)[]>([]);
  const lastUpdate = useRef(-Infinity);
  const direction = useMemo(() => new Vector3(), []);
  const desired = useRef<(PooledLight | undefined)[]>([]);
  const active = useRef<(PooledLight | undefined)[]>([]);
  const fade = useRef<number[]>([]);
  useFrame(({ camera, clock }, delta) => {
    if (clock.elapsedTime - lastUpdate.current >= UPDATE_SECONDS) {
      lastUpdate.current = clock.elapsedTime;
      camera.getWorldDirection(direction);
      const remaining = new Map(select(camera, direction).map(light => [light.target, light]));
      const retained = targets.map((_, index) => {
        const previous = desired.current[index];
        if (!previous) return undefined;
        const next = remaining.get(previous.target);
        remaining.delete(previous.target);
        return next;
      });
      const unassigned = remaining.values();
      desired.current = retained.map(light => light ?? unassigned.next().value);
    }
    lights.current.forEach((light, index) => {
      if (!light) return;
      const next = desired.current[index];
      let current = active.current[index];
      let weight = fade.current[index] ?? 0;
      const step = Math.min(delta / FADE_SECONDS, 1);
      if (current && current.target !== next?.target) {
        weight = Math.max(0, weight - step);
      }
      if (weight === 0 || current?.target === next?.target) {
        if (next && current?.target !== next.target) {
          light.position.copy(next.position);
          light.distance = next.distance;
          light.color.set(next.color ?? DEFAULT_COLOR);
          if (next.angle !== undefined) light.angle = next.angle;
          targets[index].position.copy(next.target);
          targets[index].updateMatrixWorld();
        }
        current = next;
        weight = next ? Math.min(1, weight + step) : 0;
      }
      active.current[index] = current;
      fade.current[index] = weight;
      light.intensity = (current?.intensity ?? 0) * weight;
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
