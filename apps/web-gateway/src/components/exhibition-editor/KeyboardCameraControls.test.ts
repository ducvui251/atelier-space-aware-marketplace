import { expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { updateFlyCamera } from "./KeyboardCameraControls";

it("looks in place and flies along the view with consistent speed", () => {
  const camera = new PerspectiveCamera();
  camera.position.set(10, 5, 10);
  const target = new Vector3(10, 5, 0);
  const start = camera.position.clone();
  updateFlyCamera(camera, target, new Set(), 0, 100, -100);
  expect(camera.position.equals(start)).toBe(true);
  expect(camera.getWorldDirection(new Vector3()).y).toBeGreaterThan(0);
  expect(target.distanceTo(camera.position)).toBeCloseTo(10);
  const forward = camera.getWorldDirection(new Vector3());
  updateFlyCamera(camera, target, new Set(["KeyW"]), 0.1);
  expect(camera.position.clone().sub(start).distanceTo(forward.multiplyScalar(0.8))).toBeLessThan(1e-8);
  const beforeDiagonal = camera.position.clone();
  updateFlyCamera(camera, target, new Set(["KeyW", "KeyD"]), 0.1);
  expect(camera.position.distanceTo(beforeDiagonal)).toBeCloseTo(0.8);
  const beforeFast = camera.position.clone();
  updateFlyCamera(camera, target, new Set(["KeyW", "ShiftLeft"]), 0.1);
  expect(camera.position.distanceTo(beforeFast)).toBeCloseTo(1.6);
  const beforeUp = camera.position.clone();
  updateFlyCamera(camera, target, new Set(["KeyE"]), 0.1);
  expect(camera.position.clone().sub(beforeUp).distanceTo(new Vector3(0, 0.8, 0))).toBeLessThan(1e-8);
  updateFlyCamera(camera, target, new Set(), 0, 0, -10000);
  expect(Number.isFinite(camera.quaternion.x)).toBe(true);
  expect(camera.getWorldDirection(new Vector3()).y).toBeLessThan(1);
});
