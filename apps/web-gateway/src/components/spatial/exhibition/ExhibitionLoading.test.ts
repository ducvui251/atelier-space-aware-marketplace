import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ frame: undefined as (() => void) | undefined, progress: { active: true, errors: [] as string[] } }));
vi.mock("@react-three/fiber", () => ({ useFrame: (frame: () => void) => { mocks.frame = frame; } }));
vi.mock("@react-three/drei", () => ({ useProgress: { getState: () => mocks.progress } }));
vi.mock("react", async (original) => ({ ...await original<typeof import("react")>(), useRef: (current: unknown) => ({ current }) }));
import { SceneReady } from "./ExhibitionLoading";

it("waits for loading and consecutive rendered frames before enabling exploration", () => {
  const onReady = vi.fn();
  mocks.progress = { active: true, errors: ["previous-exhibition"] };
  SceneReady({ onReady, errorBaseline: 1 });
  for (let i = 0; i < 10; i++) mocks.frame!();
  expect(onReady).not.toHaveBeenCalled();
  mocks.progress.active = false;
  for (let i = 0; i < 7; i++) mocks.frame!();
  expect(onReady).not.toHaveBeenCalled();
  mocks.progress.active = true; mocks.frame!();
  mocks.progress.active = false;
  for (let i = 0; i < 8; i++) mocks.frame!();
  expect(onReady).toHaveBeenCalledTimes(1);
  mocks.frame!(); expect(onReady).toHaveBeenCalledTimes(1);
});

it("keeps exploration blocked when an exhibition asset fails", () => {
  const onReady = vi.fn();
  mocks.progress = { active: false, errors: ["room.glb"] };
  SceneReady({ onReady });
  for (let i = 0; i < 10; i++) mocks.frame!();
  expect(onReady).not.toHaveBeenCalled();
});
