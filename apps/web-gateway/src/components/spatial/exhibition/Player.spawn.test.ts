import { expect, it, vi } from "vitest";
import { PerspectiveCamera } from "three";

const state = vi.hoisted(() => ({ camera: null as PerspectiveCamera | null }));
vi.mock("react", () => ({
  useRef: (value: unknown) => ({ current: value }),
  useMemo: (create: () => unknown) => create(),
  useEffect: (effect: () => void, dependencies: unknown[]) => {
    if (dependencies[0] === state.camera) effect();
  },
}));
vi.mock("@react-three/fiber", () => ({ useThree: () => ({ camera: state.camera }), useFrame: vi.fn() }));
vi.mock("../RoomEnvironment", () => ({ ROOM_WIDTH: 10, ROOM_DEPTH: 10 }));
import { Player } from "./Player";

it("enters at the saved world position, level height, and facing", () => {
  state.camera = new PerspectiveCamera();
  Player({ paused: true, elevation: 4, spawn: { levelId: "upper", position: [17, -12], cameraHeight: 1.8, cameraYaw: 1.2, cameraPitch: -0.1, cameraRoll: 0.2 } });
  expect(state.camera.position.toArray()).toEqual([17, 5.8, -12]);
  expect(state.camera.rotation.order).toBe("YXZ");
  expect(state.camera.rotation.x).toBe(-0.1);
  expect(state.camera.rotation.y).toBe(1.2);
  expect(state.camera.rotation.z).toBe(0.2);
  Player({});
  expect(state.camera.position.toArray()).toEqual([0, 1.6, 2.5]);
});

it("faces the art on entry when the exhibition sets no yaw, and an explicit yaw still wins", () => {
  state.camera = new PerspectiveCamera();
  Player({ paused: true, firstFrameYaw: 0.5 });
  expect(state.camera.rotation.y).toBe(0.5);
  Player({ paused: true, firstFrameYaw: 0.5, spawn: { levelId: "main", position: [0, 2.5], cameraYaw: 1.2 } });
  expect(state.camera.rotation.y).toBe(1.2);
});
