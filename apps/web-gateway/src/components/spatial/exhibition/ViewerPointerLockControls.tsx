"use client";

import { useCallback, useRef } from "react";
import { PointerLockControls } from "@react-three/drei";
import type { PointerLockControls as Controls } from "three-stdlib";

export function createPointerLockRequest(element: HTMLElement, canLock: () => boolean) {
  let pending = false;
  return async () => {
    if (pending || element.ownerDocument.pointerLockElement || !canLock()) return;
    pending = true;
    try { await element.requestPointerLock(); }
    catch { /* Browser can reject locking after Escape; wait for another click. */ }
    finally { pending = false; }
  };
}

export function ViewerPointerLockControls({ onLock, onUnlock }: { onLock: () => void; onUnlock: () => void }) {
  const retryAfter = useRef(0);
  const onUnlockRef = useRef(onUnlock);
  onUnlockRef.current = onUnlock;
  const attach = useCallback((controls: Controls | null) => {
    if (!controls) return;
    // Drei connects the canvas after attaching the ref, so resolve it on click.
    let request: ReturnType<typeof createPointerLockRequest> | undefined;
    controls.lock = () => {
      if (!controls.domElement) return;
      request ??= createPointerLockRequest(controls.domElement, () => performance.now() >= retryAfter.current);
      void request();
    };
    // Replace the dependency's console error before it registers the listener.
    (controls as unknown as { onPointerlockError: () => void }).onPointerlockError = () => {
      retryAfter.current = performance.now() + 1000;
      onUnlockRef.current();
    };
  }, []);
  return <PointerLockControls ref={attach} selector="canvas" onLock={onLock} onUnlock={() => {
    retryAfter.current = performance.now() + 1000;
    onUnlock();
  }} />;
}
