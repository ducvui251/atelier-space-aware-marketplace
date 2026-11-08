"use client";

import { useMemo, useState } from "react";
import { Object3D } from "three";
import type { ExhibitionSceneLight, ExhibitionSceneLevel } from "@atelier/contracts";
import type { ThreeEvent } from "@react-three/fiber";

/** Positions are relative to their level so moving floors keeps the lights aligned. */
export function PlacedLights({ lights = [], levels = [], editor = false, interactive = true, onSelect }: { lights?: ExhibitionSceneLight[]; levels?: ExhibitionSceneLevel[]; editor?: boolean; interactive?: boolean; onSelect?: (id: string) => void }) {
  return <group name="Placed exhibition lights">{lights.map((light) => {
    const level = levels.find((item) => item.id === light.levelId);
    return level ? <PlacedLight key={light.id} light={light} elevation={level.elevation} editor={editor} interactive={interactive} onSelect={onSelect} /> : null;
  })}</group>;
}

function PlacedLight({ light, elevation, editor, interactive, onSelect }: { light: ExhibitionSceneLight; elevation: number; editor: boolean; interactive: boolean; onSelect?: (id: string) => void }) {
  const [on, setOn] = useState(true);
  const target = useMemo(() => { const object = new Object3D(); object.position.set(0, 0, -1); return object; }, []);
  const enabled = editor || on;
  function toggle(event: ThreeEvent<MouseEvent>) {
    if (event.delta > 2) return;
    if (editor) { if (onSelect) { event.stopPropagation(); onSelect(light.id); } return; }
    if (!interactive) return;
    event.stopPropagation();
    setOn((value) => !value);
  }
  return <group position={[light.position[0], elevation + light.position[1], light.position[2]]} rotation={light.rotation ?? [0, 0, 0]}>
    {light.type === "fixture" ? <group name="Light fixture" onClick={toggle}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.07, 0.09, 0.18, 16]} /><meshStandardMaterial color="#d5d1c7" metalness={0.45} roughness={0.4} /></mesh>
      <mesh position={[0, 0, -0.095]} rotation={[0, Math.PI, 0]}><circleGeometry args={[0.07, 16]} /><meshBasicMaterial color={enabled ? light.color : "#57534c"} toneMapped={false} /></mesh>
    </group> : editor ? <mesh name="Light source marker" onClick={toggle}><sphereGeometry args={[0.12, 12, 8]} /><meshBasicMaterial color="#38bdf8" /></mesh> : null}
    {enabled ? light.rotation ? <><primitive object={target} /><spotLight target={target} color={light.color} intensity={light.intensity} distance={light.distance} angle={0.65} penumbra={0.75} decay={2} /></> : <pointLight color={light.color} intensity={light.intensity} distance={light.distance} decay={2} /> : null}
  </group>;
}
