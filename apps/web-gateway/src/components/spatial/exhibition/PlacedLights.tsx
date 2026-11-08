"use client";

import { useMemo, useRef, useState, type MutableRefObject } from "react";
import { Euler, Vector3 } from "three";
import type { ExhibitionSceneLight, ExhibitionSceneLevel } from "@atelier/contracts";
import type { ThreeEvent } from "@react-three/fiber";
import { rankNearestLights } from "./light-pool";
import { LightPool, type PooledLight } from "./LightPool";

/** Real GPU lights shared by all placed lights of each kind (a light with a rotation is a spot). */
const SPOT_POOL_SIZE = 8;
const POINT_POOL_SIZE = 4;

export interface WorldPlacedLight { light: ExhibitionSceneLight; position: Vector3; target: Vector3 }
/** Which placed lights visitors switched off (all start on); read by the pools, written by each light. */
interface LightSwitches { off: Set<string>; version: MutableRefObject<number> }

/** World positions: relative to their level, so moving floors keeps the lights aligned. Spots aim along local -Z. */
export function worldPlacedLights(lights: ExhibitionSceneLight[], levels: ExhibitionSceneLevel[]): WorldPlacedLight[] {
  return lights.flatMap((light) => {
    const level = levels.find((item) => item.id === light.levelId);
    if (!level) return [];
    const position = new Vector3(light.position[0], level.elevation + light.position[1], light.position[2]);
    const target = light.rotation ? new Vector3(0, 0, -1).applyEuler(new Euler(...light.rotation)).add(position) : position.clone();
    return [{ light, position, target }];
  });
}

/** Lights eligible for a pooled GPU light: every light in the editor, the switched-on ones for visitors. */
export function placedLightCandidates(lights: WorldPlacedLight[], switchedOff: ReadonlySet<string>, editor: boolean): WorldPlacedLight[] {
  return editor ? lights : lights.filter((entry) => !switchedOff.has(entry.light.id));
}

/**
 * The pool's slots go to the nearest lights (ahead of the camera first), with no distance cut:
 * placed lights can reach 30 m and the editor orbits far away, so a light that fits the pool is
 * always lit. Only when there are more lights than slots do the farthest go dark.
 */
export function poolPlacedLights(entries: WorldPlacedLight[], cameraPosition: Vector3, cameraDirection: Vector3, limit: number): PooledLight[] {
  return rankNearestLights(entries, cameraPosition, cameraDirection, { limit, maxDistanceSq: Infinity }).map(({ item }) => ({
    position: item.position, target: item.target, angle: 0.65, distance: item.light.distance, intensity: item.light.intensity, color: item.light.color,
  }));
}

export function PlacedLights({ lights = [], levels = [], editor = false, interactive = true, onSelect }: { lights?: ExhibitionSceneLight[]; levels?: ExhibitionSceneLevel[]; editor?: boolean; interactive?: boolean; onSelect?: (id: string) => void }) {
  const world = useMemo(() => worldPlacedLights(lights, levels), [lights, levels]);
  const version = useRef(0);
  const switches = useMemo<LightSwitches>(() => ({ off: new Set(), version }), []);
  const spots = world.filter((entry) => entry.light.rotation);
  const points = world.filter((entry) => !entry.light.rotation);
  return <group name="Placed exhibition lights">
    {world.map((entry) => <PlacedLight key={entry.light.id} entry={entry} editor={editor} interactive={interactive} onSelect={onSelect} switches={switches} />)}
    <LightPool name="Placed spot lights" kind="spot" penumbra={0.75} size={Math.min(SPOT_POOL_SIZE, spots.length)} version={version}
      select={(camera, direction) => poolPlacedLights(placedLightCandidates(spots, switches.off, editor), camera.position, direction, SPOT_POOL_SIZE)} />
    <LightPool name="Placed point lights" kind="point" size={Math.min(POINT_POOL_SIZE, points.length)} version={version}
      select={(camera, direction) => poolPlacedLights(placedLightCandidates(points, switches.off, editor), camera.position, direction, POINT_POOL_SIZE)} />
  </group>;
}

function PlacedLight({ entry: { light, position }, editor, interactive, onSelect, switches }: { entry: WorldPlacedLight; editor: boolean; interactive: boolean; onSelect?: (id: string) => void; switches: LightSwitches }) {
  const [on, setOn] = useState(true);
  const enabled = editor || on;
  function toggle(event: ThreeEvent<MouseEvent>) {
    if (event.delta > 2) return;
    if (editor) { if (onSelect) { event.stopPropagation(); onSelect(light.id); } return; }
    if (!interactive) return;
    event.stopPropagation();
    const next = !on;
    setOn(next);
    if (next) switches.off.delete(light.id); else switches.off.add(light.id);
    switches.version.current += 1;
  }
  return <group position={position} rotation={light.rotation ?? [0, 0, 0]}>
    {light.type === "fixture" ? <group name="Light fixture" onClick={toggle}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.07, 0.09, 0.18, 16]} /><meshStandardMaterial color="#d5d1c7" metalness={0.45} roughness={0.4} /></mesh>
      <mesh position={[0, 0, -0.095]} rotation={[0, Math.PI, 0]}><circleGeometry args={[0.07, 16]} /><meshBasicMaterial color={enabled ? light.color : "#57534c"} toneMapped={false} /></mesh>
    </group> : editor ? <mesh name="Light source marker" onClick={toggle}><sphereGeometry args={[0.12, 12, 8]} /><meshBasicMaterial color="#38bdf8" /></mesh> : null}
  </group>;
}
