"use client";

import type { ExhibitionSceneStair } from "@atelier/contracts";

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

export function StaircaseMesh({ stair, elevation = 0 }: { stair: ExhibitionSceneStair; elevation?: number }) {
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
