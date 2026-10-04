"use client";

import { useCallback, useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

export interface OrbitControlsHandle {
  object: THREE.Camera;
  enabled: boolean;
  enableDamping: boolean;
  mouseButtons: {
    LEFT?: number;
    MIDDLE?: number;
    RIGHT?: number;
  };
  target: THREE.Vector3;
  update: () => void;
}

const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD"]);
const VERTICAL_KEYS = new Set(["KeyQ", "KeyE"]);
const SHIFT_KEYS = new Set(["ShiftLeft", "ShiftRight"]);
const CAMERA_MOVE_SPEED = 8;
const LOOK_SENSITIVITY = 0.0025;

export function updateFlyCamera(camera: THREE.Camera, target: THREE.Vector3, keys: Set<string>, delta: number, movementX = 0, movementY = 0) {
  const distance = camera.position.distanceTo(target);
  if (movementX || movementY) {
    const rotation = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ");
    rotation.y -= movementX * LOOK_SENSITIVITY;
    rotation.x = THREE.MathUtils.clamp(rotation.x - movementY * LOOK_SENSITIVITY, -Math.PI / 2 + 0.001, Math.PI / 2 - 0.001);
    rotation.z = 0;
    camera.quaternion.setFromEuler(rotation);
  }
  const movement = new THREE.Vector3(
    Number(keys.has("KeyD")) - Number(keys.has("KeyA")),
    0,
    Number(keys.has("KeyS")) - Number(keys.has("KeyW")),
  ).applyQuaternion(camera.quaternion);
  movement.y += Number(keys.has("KeyE")) - Number(keys.has("KeyQ"));
  const speed = CAMERA_MOVE_SPEED * (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 2 : 1);
  camera.position.add(movement.normalize().multiplyScalar(speed * Math.min(delta, 0.1)));
  target.copy(camera.position).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), distance);
}

export function KeyboardCameraControls({
  controlsRef,
  disabled = false,
}: {
  controlsRef: { current: OrbitControlsHandle | null };
  disabled?: boolean;
}) {
  const { camera, gl, scene } = useThree();
  const pressedKeys = useRef(new Set<string>());
  const rightMouseButtonDown = useRef(false);
  const altKeyDown = useRef(false);
  const leftMouseButtonDown = useRef(false);
  const orbitPivot = useRef<THREE.Vector3 | null>(null);
  const raycaster = useRef(new THREE.Raycaster());
  const pointer = useRef(new THREE.Vector2());
  const flyControlsState = useRef<{ enabled: boolean; enableDamping: boolean } | null>(null);

  const clearPressedKeys = useCallback(() => pressedKeys.current.clear(), []);

  useEffect(() => {
    const isEditingText = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === "AltLeft" || event.code === "AltRight") {
        altKeyDown.current = true;
        if (!leftMouseButtonDown.current && controlsRef.current) {
          controlsRef.current.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
        }
        return;
      }
      if (disabled || !rightMouseButtonDown.current || isEditingText(event.target)) return;
      if (!MOVE_KEYS.has(event.code) && !VERTICAL_KEYS.has(event.code) && !SHIFT_KEYS.has(event.code)) return;
      if (MOVE_KEYS.has(event.code) || VERTICAL_KEYS.has(event.code)) event.preventDefault();
      pressedKeys.current.add(event.code);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === "AltLeft" || event.code === "AltRight") {
        altKeyDown.current = false;
        if (!leftMouseButtonDown.current && controlsRef.current) {
          controlsRef.current.mouseButtons.LEFT = undefined;
        }
      }
      pressedKeys.current.delete(event.code);
    };
    const endFly = () => {
      rightMouseButtonDown.current = false;
      pressedKeys.current.clear();
      const controls = controlsRef.current;
      if (controls && flyControlsState.current) {
        controls.enabled = flyControlsState.current.enabled;
        controls.enableDamping = flyControlsState.current.enableDamping;
      }
      flyControlsState.current = null;
      if (document.pointerLockElement === gl.domElement) document.exitPointerLock();
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (event.button === 2 && !disabled && controlsRef.current?.enabled) {
        event.preventDefault();
        const controls = controlsRef.current;
        flyControlsState.current = { enabled: controls.enabled, enableDamping: controls.enableDamping };
        controls.enableDamping = false;
        controls.update();
        controls.enabled = false;
        rightMouseButtonDown.current = true;
        orbitPivot.current = null;
        gl.domElement.requestPointerLock()?.catch(() => { /* Drag still works if pointer lock is unavailable. */ });
      }
      if (event.button === 1) event.preventDefault();
      if (event.button === 0 && controlsRef.current) {
        leftMouseButtonDown.current = true;
        const rotate = event.altKey || altKeyDown.current;
        controlsRef.current.mouseButtons.LEFT = rotate ? THREE.MOUSE.ROTATE : undefined;
        if (rotate) {
          event.preventDefault();
          orbitPivot.current = null;
          const bounds = gl.domElement.getBoundingClientRect();
          if (!disabled && bounds.width && bounds.height) {
            pointer.current.set(
              ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
              -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
            );
            raycaster.current.setFromCamera(pointer.current, camera);
            const hit = raycaster.current.intersectObjects(scene.children, true)[0];
            if (hit) orbitPivot.current = hit.point.clone();
          }
        } else {
          orbitPivot.current = null;
        }
      }
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (event.button === 2) endFly();
      if (event.button === 0) {
        leftMouseButtonDown.current = false;
        if (controlsRef.current) {
          controlsRef.current.mouseButtons.LEFT = altKeyDown.current ? THREE.MOUSE.ROTATE : undefined;
        }
      }
    };
    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };
    const handleMouseDown = (event: MouseEvent) => {
      if (event.button === 1) event.preventDefault();
    };
    const handleMouseUp = (event: MouseEvent) => {
      if (event.button === 2) endFly();
    };
    const handleMouseMove = (event: MouseEvent) => {
      if (disabled || !rightMouseButtonDown.current || !controlsRef.current) return;
      if (!(event.buttons & 2)) { endFly(); return; }
      updateFlyCamera(camera, controlsRef.current.target, pressedKeys.current, 0, event.movementX, event.movementY);
      controlsRef.current.update();
    };
    const handlePointerLockChange = () => {
      if (document.pointerLockElement !== gl.domElement || !rightMouseButtonDown.current) endFly();
    };
    const handleAuxClick = (event: MouseEvent) => {
      if (event.button === 1) event.preventDefault();
    };
    const clearInputState = () => {
      endFly();
      altKeyDown.current = false;
      leftMouseButtonDown.current = false;
      orbitPivot.current = null;
      clearPressedKeys();
      if (controlsRef.current) controlsRef.current.mouseButtons.LEFT = undefined;
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    gl.domElement.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("pointerup", handlePointerUp);
    gl.domElement.addEventListener("contextmenu", handleContextMenu);
    gl.domElement.addEventListener("mousedown", handleMouseDown, true);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("mousemove", handleMouseMove);
    gl.domElement.addEventListener("auxclick", handleAuxClick, true);
    window.addEventListener("blur", clearInputState);
    document.addEventListener("pointerlockchange", handlePointerLockChange);
    return () => {
      clearInputState();
      document.removeEventListener("pointerlockchange", handlePointerLockChange);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      gl.domElement.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("pointerup", handlePointerUp);
      gl.domElement.removeEventListener("contextmenu", handleContextMenu);
      gl.domElement.removeEventListener("mousedown", handleMouseDown, true);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("mousemove", handleMouseMove);
      gl.domElement.removeEventListener("auxclick", handleAuxClick, true);
      window.removeEventListener("blur", clearInputState);
    };
  }, [camera, clearPressedKeys, controlsRef, disabled, gl, scene]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (controls && orbitPivot.current) {
      controls.target.lerp(orbitPivot.current, 1 - Math.exp(-12 * delta));
      if (controls.target.distanceToSquared(orbitPivot.current) < 0.0001) {
        controls.target.copy(orbitPivot.current);
        orbitPivot.current = null;
      }
      controls.update();
    }
    if (disabled || !controls || !rightMouseButtonDown.current || pressedKeys.current.size === 0) return;

    updateFlyCamera(camera, controls.target, pressedKeys.current, delta);
    controls.update();
  });

  return null;
}
