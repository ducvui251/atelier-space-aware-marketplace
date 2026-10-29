"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import type { Mesh } from "three";
import { dragLook, isClickDelta, resolveWalkTarget, type Bounds, type WalkRequest, type WallSegment } from "./viewer-input";
import { getPremadeFloor, type PremadeFloor } from "./premade-floor";

interface ViewerInputControllerProps {
  useModelFloor?: boolean;
  enabled: boolean;
  elevation: number;
  walk: { current: WalkRequest | null };
  limits: { bounds: Bounds; walls: WallSegment[]; radius?: number };
}

const RING_LIFT_M = 0.02;
// Rooms are at most a few tens of metres wide; the plane only has to cover every reachable floor point.
const FLOOR_PICK_SIZE_M = 200;

/**
 * Pointer input for the viewer without pointer lock: dragging turns the view, a quick click on the
 * floor asks the Player to walk there, and (on hover devices) a ring shows where a click would go.
 * Artworks and doors sit in front of the floor and stop the event first, so they never become walks.
 */
export function ViewerInputController({ enabled, elevation, walk, limits, useModelFloor = true }: ViewerInputControllerProps) {
  const { camera, gl, scene } = useThree();
  const [floor, setFloor] = useState<PremadeFloor | null>(null);
  useFrame(() => {
    const current = useModelFloor ? getPremadeFloor(scene) : null;
    if (current !== floor) setFloor(current);
  });
  const ring = useRef<Mesh>(null);
  const hoverDevice = useMemo(() => typeof window !== "undefined" && window.matchMedia("(hover: hover)").matches, []);

  useEffect(() => {
    if (!enabled) return undefined;
    const canvas = gl.domElement;
    const previousTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = "none"; // let a touch drag turn the view instead of scrolling the page
    let drag: { id: number; x: number; y: number; moved: number } | null = null;

    const handleMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag.x = event.clientX;
      drag.y = event.clientY;
      drag.moved += Math.hypot(dx, dy);
      if (isClickDelta(drag.moved)) return; // still a click-sized wobble: do not turn yet
      camera.rotation.order = "YXZ";
      const look = dragLook({ yaw: camera.rotation.y, pitch: camera.rotation.x }, dx, dy);
      camera.rotation.y = look.yaw;
      camera.rotation.x = look.pitch;
    };
    const handleUp = () => {
      drag = null;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
    const handleDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 };
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    };
    canvas.addEventListener("pointerdown", handleDown);
    return () => {
      canvas.removeEventListener("pointerdown", handleDown);
      handleUp();
      canvas.style.touchAction = previousTouchAction;
    };
  }, [camera, enabled, gl]);

  if (!enabled) return null;

  const target = (event: ThreeEvent<PointerEvent | MouseEvent>) =>
    resolveWalkTarget({ x: camera.position.x, z: camera.position.z }, { x: event.point.x, z: event.point.z }, limits);

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (floor && event.point.y >= camera.position.y) return;
    if (!isClickDelta(event.delta)) return;
    event.stopPropagation();
    const destination = target(event);
    walk.current = { x: destination.x, z: destination.z };
  };
  const handleHover = (event: ThreeEvent<PointerEvent>) => {
    if (floor && event.point.y >= camera.position.y) { hideRing(); return; }
    if (!hoverDevice || !ring.current) return;
    const destination = target(event);
    const reachable = Math.hypot(destination.x - event.point.x, destination.z - event.point.z) < 0.05;
    ring.current.visible = reachable;
    if (reachable) ring.current.position.set(destination.x, event.point.y + RING_LIFT_M, destination.z);
  };
  const hideRing = () => { if (ring.current) ring.current.visible = false; };

  return (
    <>
      {floor ? <primitive object={floor.mesh} dispose={null} onClick={handleClick} onPointerMove={handleHover} onPointerOut={hideRing} /> : <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, elevation, 0]} onClick={handleClick} onPointerMove={handleHover} onPointerOut={hideRing}>
        <planeGeometry args={[FLOOR_PICK_SIZE_M, FLOOR_PICK_SIZE_M]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} visible={false} raycast={() => null}>
        <ringGeometry args={[0.16, 0.2, 40]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.85} depthWrite={false} />
      </mesh>
    </>
  );
}
