import { expect, it, vi } from "vitest";
vi.mock("@react-three/drei", () => ({ PointerLockControls: vi.fn() }));
import { createPointerLockRequest } from "./ViewerPointerLockControls";

it("waits after unlock, skips existing locks, and catches browser rejection", async () => {
  const requestPointerLock = vi.fn().mockRejectedValue(new Error("SecurityError"));
  const ownerDocument = { pointerLockElement: null as unknown };
  const element = { requestPointerLock, ownerDocument } as unknown as HTMLElement;
  let allowed = false;
  const request = createPointerLockRequest(element, () => allowed);
  await request();
  expect(requestPointerLock).not.toHaveBeenCalled();
  allowed = true;
  await expect(request()).resolves.toBeUndefined();
  expect(requestPointerLock).toHaveBeenCalledTimes(1);
  ownerDocument.pointerLockElement = element;
  await request();
  expect(requestPointerLock).toHaveBeenCalledTimes(1);
  ownerDocument.pointerLockElement = null;
  let finish!: () => void;
  requestPointerLock.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
  const first = request();
  await request();
  expect(requestPointerLock).toHaveBeenCalledTimes(2);
  finish();
  await first;
});
