"use client";

import { stairLocalRoute, STAIR_WIDTH, type ExhibitionSceneStair } from "@atelier/contracts";

const STEP_COUNT = 16;
const STEP_RISE = 0.2;
const TREAD = 0.25;
const WIDTH = 1.1;

function StairStep({ position, size }: { position: [number, number, number]; size: [number, number, number] }) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color="#c6b69f" roughness={0.78} />
    </mesh>
  );
}

export function StaircaseMesh({ stair, elevation = 0, rise }: { stair: ExhibitionSceneStair; elevation?: number; rise?: number }) {
  if (rise !== undefined) {
    const route = stairLocalRoute(stair);
    const spans = route.slice(1).map((point, index) => Math.hypot(point[0] - route[index][0], point[1] - route[index][1]));
    const total = spans.reduce((sum, span) => sum + span, 0);
    const treads: Array<{ position: [number, number, number]; size: [number, number, number] }> = [];
    let progress = 0;
    for (let leg = 0; leg < spans.length; leg++) {
      const start = route[leg], end = route[leg + 1], span = spans[leg];
      const count = Math.max(1, Math.ceil(span / 0.25), Math.ceil(rise * span / total / 0.2));
      for (let step = 0; step < count; step++) {
        const fraction = (step + 0.5) / count;
        const height = rise * (progress + span * (step + 1) / count) / total;
        treads.push({ position: [start[0] + (end[0] - start[0]) * fraction, height / 2, start[1] + (end[1] - start[1]) * fraction], size: start[0] === end[0] ? [STAIR_WIDTH, height, span / count] : [span / count, height, STAIR_WIDTH] });
      }
      progress += span;
      if (leg < spans.length - 1) treads.push({ position: [end[0], rise * progress / total - 0.06, end[1]], size: [STAIR_WIDTH, 0.12, STAIR_WIDTH] });
    }
    return <group position={[stair.position[0], elevation, stair.position[1]]} rotation={[0, stair.rotationY ?? 0, 0]}>{treads.map((step, index) => <StairStep key={index} {...step} />)}</group>;
  }
  const steps: Array<{ position: [number, number, number]; size: [number, number, number] }> = [];
  const side = stair.type.endsWith("left") ? -1 : 1;

  for (let index = 0; index < STEP_COUNT; index += 1) {
    if (stair.type === "straight") {
      const height = (index + 1) * STEP_RISE;
      const y = height / 2;
      steps.push({ position: [0, y, -2 + (index + 0.5) * TREAD], size: [WIDTH, height, TREAD] });
    } else if (stair.type.startsWith("l-")) {
      if (index < STEP_COUNT / 2) {
        const height = (index + 1) * STEP_RISE;
        const y = height / 2;
        steps.push({ position: [0, y, -2 + (index + 0.5) * TREAD], size: [WIDTH, height, TREAD] });
      } else {
        const turn = index - STEP_COUNT / 2;
        const baseHeight = STEP_COUNT / 2 * STEP_RISE;
        const height = (turn + 1) * STEP_RISE;
        const y = baseHeight + height / 2;
        steps.push({ position: [side * (turn + 0.5) * TREAD, y, 0.4], size: [TREAD, height, WIDTH] });
      }
    } else {
      const flightIndex = index % (STEP_COUNT / 2);
      const baseHeight = index < STEP_COUNT / 2 ? 0 : STEP_COUNT / 2 * STEP_RISE;
      const height = (flightIndex + 1) * STEP_RISE;
      const y = baseHeight + height / 2;
      const x = index < STEP_COUNT / 2 ? -side * 0.65 : side * 0.65;
      const z = index < STEP_COUNT / 2
        ? -2 + (flightIndex + 0.5) * TREAD
        : -(flightIndex + 0.5) * TREAD;
      steps.push({ position: [x, y, z], size: [WIDTH, height, TREAD] });
    }
  }

  return (
    <group position={[stair.position[0], elevation, stair.position[1]]} rotation={[0, stair.rotationY ?? 0, 0]}>
      {stair.type.startsWith("u-") ? <StairStep position={[0, STEP_COUNT * STEP_RISE / 2, 0.2]} size={[2.3, 0.16, 0.8]} /> : null}
      {stair.type.startsWith("l-") ? <StairStep position={[side * 0.55, STEP_COUNT * STEP_RISE / 2, 0.1]} size={[1.6, 0.16, 1.4]} /> : null}
      {steps.map((step, index) => <StairStep key={index} {...step} />)}
    </group>
  );
}
