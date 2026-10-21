import { expect, it, vi } from "vitest";
import { PerspectiveCamera } from "three";

const state = vi.hoisted(() => ({ camera: null as PerspectiveCamera | null, frame: null as ((state: unknown, delta: number) => void) | null }));
vi.mock("react", () => ({
  useRef: (value: unknown) => ({ current: value }),
  useMemo: (create: () => unknown) => create(),
  useEffect: (effect: () => void, dependencies: unknown[]) => {
    if (dependencies[0] === state.camera) effect();
  },
}));
vi.mock("@react-three/fiber", () => ({
  useThree: () => ({ camera: state.camera }),
  useFrame: (callback: (state: unknown, delta: number) => void) => { state.frame = callback; },
}));
vi.mock("../RoomEnvironment", () => ({ ROOM_WIDTH: 10, ROOM_DEPTH: 10 }));
import { Player } from "./Player";
import type { WalkRequest } from "./viewer-input";

// The default spawn is (0, 2.5); one 0.1 s frame at 3.2 m/s moves 0.32 m.
const wall = { id: "w1", levelId: "l1", start: [-5, 1] as [number, number], end: [5, 1] as [number, number], height: 3, thickness: 0.15 };

it("does not walk through a wall, stopping its body radius plus half the thickness short", () => {
  const { ref, camera } = state0({ x: 0, z: -2.5 }, { wallSegments: [wall] });
  for (let frame = 0; frame < 30; frame += 1) state.frame?.(null, 0.1);
  expect(camera.position.z).toBeGreaterThan(1.4); // wall at z = 1, 0.35 + 0.075 clearance
  expect(camera.position.z).toBeLessThan(1.6);
  expect(ref.current).toBeNull();
});

it("stays inside the bounds it is given even when the room model is wider", () => {
  const { camera } = state0({ x: 4, z: 2.5 }, { bounds: { minX: -1, maxX: 1, minZ: -3, maxZ: 3 } });
  for (let frame = 0; frame < 30; frame += 1) state.frame?.(null, 0.1);
  expect(camera.position.x).toBeCloseTo(1, 2);
});

function state0(walk: WalkRequest | null, props: { paused?: boolean; wallSegments?: unknown[]; bounds?: { minX: number; maxX: number; minZ: number; maxZ: number } } = {}) {
  return start(walk, props as never);
}

function start(walk: WalkRequest | null, props: { paused?: boolean } = {}) {
  state.camera = new PerspectiveCamera();
  const ref = { current: walk };
  Player({ walk: ref, ...props });
  return { ref, camera: state.camera };
}

it("walks toward the requested spot at the normal move speed", () => {
  const { ref, camera } = start({ x: 0, z: -2.5 });
  state.frame?.(null, 0.1);
  expect(camera.position.z).toBeCloseTo(2.18, 2);
  expect(camera.position.x).toBeCloseTo(0, 5);
  expect(ref.current).not.toBeNull();
});

it("lands on the spot, clears the request, turns to the requested yaw and reports arrival once", () => {
  const onArrive = vi.fn();
  const { ref, camera } = start({ x: 0, z: 2.4, yaw: 1.2, onArrive });
  state.frame?.(null, 0.1);
  expect(camera.position.z).toBeCloseTo(2.4, 5);
  expect(ref.current).toBeNull();
  expect(camera.rotation.y).toBeCloseTo(1.2, 5);
  state.frame?.(null, 0.1);
  expect(onArrive).toHaveBeenCalledTimes(1);
});

it("does not move while paused and drops the request", () => {
  const { ref, camera } = start({ x: 0, z: -2.5 }, { paused: true });
  state.frame?.(null, 0.1);
  expect(camera.position.z).toBeCloseTo(2.5, 5);
  expect(ref.current).toBeNull();
});

it("gives up a walk that is blocked instead of pushing forever", () => {
  const { ref, camera } = start({ x: 20, z: 2.5 }); // beyond the 10 m default room, so the bounds stop it at x = 4.65
  for (let frame = 0; frame < 12; frame += 1) state.frame?.(null, 0.5);
  expect(camera.position.x).toBeCloseTo(4.65, 2);
  expect(ref.current).toBeNull();
});

it("stays put with no request", () => {
  const { camera } = start(null);
  state.frame?.(null, 0.1);
  expect(camera.position.toArray()).toEqual([0, 1.6, 2.5]);
});


it("moves the camera up and down connected stairs and changes the visitor floor after the landing", () => {
  state.camera = new PerspectiveCamera();
  const onLevelChange = vi.fn();
  const onArrive = vi.fn();
  const walk = { current: { x: 0, z: 3, onArrive } as WalkRequest | null };
  const scene = { version: 1 as const, activeLevelId: "lower", walls: [], levels: [
    { id: "lower", name: "Lower", elevation: 2, floor: { width: 20, depth: 20 } },
    { id: "upper", name: "Upper", elevation: 6.2, floor: { width: 20, depth: 20 } },
  ], stairs: [{ id: "stairs", levelId: "lower", toLevelId: "upper", type: "straight" as const, position: [0, 0] as [number, number] }] };
  Player({ scene, roomWidth: 20, roomDepth: 20, elevation: 2, spawn: { levelId: "lower", position: [0, -3] }, onLevelChange, walk });
  for (let frame = 0; frame < 10; frame++) state.frame?.(null, 0.1);
  expect(state.camera.position.y).toBeGreaterThan(3.6);
  expect(state.camera.position.y).toBeLessThan(7.8);
  for (let frame = 0; frame < 12; frame++) state.frame?.(null, 0.1);
  expect(state.camera.position.y).toBeCloseTo(7.8);
  expect(state.camera.position.z).toBeCloseTo(3);
  expect(onLevelChange).toHaveBeenLastCalledWith("upper");
  expect(onArrive).toHaveBeenCalledOnce();
  walk.current = { x: 0, z: -3 };
  for (let frame = 0; frame < 22; frame++) state.frame?.(null, 0.1);
  expect(state.camera.position.y).toBeCloseTo(3.6);
  expect(onLevelChange).toHaveBeenLastCalledWith("lower");
});

it("keeps out of a pre-made room model's walls, which the scene does not hold", () => {
  const scene = { version: 1, activeLevelId: "l1", levels: [{ id: "l1", name: "Ground", elevation: 0, floor: { width: 30, depth: 30 } }], walls: [], doors: [], stairs: [] };
  const modelWalls = [{ start: [-5, 1] as [number, number], end: [5, 1] as [number, number], thickness: 0 }];
  const { camera } = state0({ x: 0, z: -2.5 }, { scene, modelWalls, bounds: { minX: -14, maxX: 14, minZ: -14, maxZ: 14 } } as never);
  for (let frame = 0; frame < 30; frame += 1) state.frame?.(null, 0.1);
  expect(camera.position.z).toBeGreaterThan(1.3); // face at z = 1, body radius 0.35
});
