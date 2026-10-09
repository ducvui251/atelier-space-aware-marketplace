import { expect, it, vi } from "vitest";
import { Euler, PerspectiveCamera, Quaternion } from "three";

const state = vi.hoisted(() => ({ camera: null as PerspectiveCamera | null, frame: null as ((state: unknown, delta: number) => void) | null, reduced: false }));
vi.mock("react", () => ({
  useRef: (value: unknown) => ({ current: value }),
  useEffect: (effect: () => void) => effect(),
}));
vi.mock("@react-three/fiber", () => ({
  useThree: () => ({ camera: state.camera }),
  useFrame: (callback: typeof state.frame) => { state.frame = callback; },
}));
vi.mock("./reduced-motion", () => ({ prefersReducedMotion: () => state.reduced }));
import { GuidedTourCamera } from "./GuidedTourCamera";

function start(reduced = false) {
  state.camera = new PerspectiveCamera();
  state.camera.position.set(0, 1.6, 0);
  state.reduced = reduced;
  const onArrive = vi.fn();
  GuidedTourCamera({ target: { point: { id: "work", position: [4, 2], cameraYaw: Math.PI / 2 } }, elevation: 0, onArrive });
  return { camera: state.camera, onArrive };
}

it("eases position and rotation together and reports arrival once after 1.25 seconds", () => {
  const { camera, onArrive } = start();
  state.frame?.(null, 0.3125);
  expect(camera.position.x).toBeCloseTo(4 * 0.15625);
  expect(onArrive).not.toHaveBeenCalled();
  state.frame?.(null, 0.3125);
  expect(camera.position.toArray()).toEqual([2, 1.6, 1]);
  expect(camera.quaternion.angleTo(new Quaternion().setFromEuler(new Euler(0, Math.PI / 4, 0, "YXZ")))).toBeCloseTo(0);
  state.frame?.(null, 0.625);
  expect(camera.position.toArray()).toEqual([4, 1.6, 2]);
  state.frame?.(null, 1);
  expect(onArrive).toHaveBeenCalledTimes(1);
});

it("arrives immediately when reduced motion is requested", () => {
  const { camera, onArrive } = start(true);
  state.frame?.(null, 0.01);
  expect(camera.position.toArray()).toEqual([4, 1.6, 2]);
  expect(onArrive).toHaveBeenCalledTimes(1);
});
