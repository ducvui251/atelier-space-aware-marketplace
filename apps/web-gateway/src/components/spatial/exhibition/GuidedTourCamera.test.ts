import { expect, it, vi } from "vitest";
import { Euler, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, Scene } from "three";
import { PREMADE_FLOOR_NAME } from "./premade-floor";

const state = vi.hoisted(() => ({ camera: null as PerspectiveCamera | null, scene: undefined as Scene | undefined, frame: null as ((state: unknown, delta: number) => void) | null, reduced: false }));
vi.mock("react", () => ({
  useRef: (value: unknown) => ({ current: value }),
  useEffect: (effect: () => void) => effect(),
}));
vi.mock("@react-three/fiber", () => ({
  useThree: () => ({ camera: state.camera, scene: state.scene }),
  useFrame: (callback: typeof state.frame) => { state.frame = callback; },
}));
vi.mock("./reduced-motion", () => ({ prefersReducedMotion: () => state.reduced }));
import { GuidedTourCamera } from "./GuidedTourCamera";

function start(reduced = false, scene?: Scene) {
  state.scene = scene;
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

it("keeps the artwork-view camera at eye height above a recessed premade floor", () => {
  const scene = new Scene(), root = new Group(); root.name = PREMADE_FLOOR_NAME;
  const floor = new Mesh(new PlaneGeometry(20, 20), new MeshBasicMaterial());
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.3; root.add(floor); scene.add(root);
  const { camera } = start(false, scene);
  state.frame?.(null, 0.625);
  expect(camera.position.y).toBeCloseTo(1.3);
  state.frame?.(null, 0.625);
  expect(camera.position.toArray()).toEqual([4, expect.closeTo(1.3), 2]);
});
