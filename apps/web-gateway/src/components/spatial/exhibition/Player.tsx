"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ROOM_DEPTH, ROOM_WIDTH } from "../RoomEnvironment";
import { VIEWER_RADIUS, type ExhibitionViewerSpawn, type ExhibitionSceneDoor, type SceneWall } from "@atelier/contracts";
import { collisionWallsForDoors } from "../door-geometry";
import { prefersReducedMotion } from "./reduced-motion";
import { moveWithWalls, stepToward, type Bounds, type WalkRequest } from "./viewer-input";

const MOVE_SPEED = 3.2;
const PLAYER_RADIUS = VIEWER_RADIUS;
const EYE_HEIGHT = 1.6;

type MoveDirection = "forward" | "backward" | "left" | "right";

const KEY_MAP: Record<string, MoveDirection> = {
  KeyW: "forward",
  ArrowUp: "forward",
  KeyS: "backward",
  ArrowDown: "backward",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
};

const pressedKeys = new Set<MoveDirection>();

interface PlayerProps {
  spawn?: ExhibitionViewerSpawn;
  /** Freezes WASD movement (e.g. while an artwork detail panel is open). */
  paused?: boolean;
  elevation?: number;
  /** Room footprint for the collision bounds — must match the RoomEnvironment rendered alongside this Player. */
  roomWidth?: number;
  roomDepth?: number;
  /** Where the visitor's centre may stand; overrides the box derived from roomWidth/roomDepth (use the room's real wall faces). */
  bounds?: Bounds;
  /** Custom wall segments the visitor cannot walk through (open doors leave a gap). */
  wallSegments?: SceneWall[];
  doors?: ExhibitionSceneDoor[];
  openDoorIds?: ReadonlySet<string>;
  /** A pending click-to-move request. The Player walks to it through the same collision as WASD; a key press or `paused` cancels it. */
  walk?: { current: WalkRequest | null };
  /** Yaw (radians) to enter facing when the exhibition's own viewer start does not set one. */
  firstFrameYaw?: number;
}

/**
 * WASD + mouse-look player. Movement keeps the visitor's body (radius plus half the wall thickness)
 * clear of every wall segment, sliding along walls, and inside `bounds` (the room's real wall faces
 * when known, else a box derived from the room size).
 */
export function Player({ spawn, paused = false, elevation = 0, roomWidth = ROOM_WIDTH, roomDepth = ROOM_DEPTH, wallSegments, doors, openDoorIds = new Set<string>(), walk, firstFrameYaw, bounds }: PlayerProps) {
  const { camera } = useThree();
  const position = useRef(new THREE.Vector3(0, elevation + EYE_HEIGHT, 2.5));
  const limits: Bounds = bounds ?? { minX: -(roomWidth / 2 - PLAYER_RADIUS), maxX: roomWidth / 2 - PLAYER_RADIUS, minZ: -(roomDepth / 2 - PLAYER_RADIUS), maxZ: roomDepth / 2 - PLAYER_RADIUS };
  const collisionWalls = useMemo(() => collisionWallsForDoors(wallSegments, doors, openDoorIds), [doors, openDoorIds, wallSegments]);
  const walls = useMemo(() => (collisionWalls ?? []).map((wall) => ({ start: wall.start, end: wall.end, thickness: wall.thickness })), [collisionWalls]);
  const spawnX = spawn?.position[0] ?? 0;
  const spawnZ = spawn?.position[1] ?? 2.5;

  useEffect(() => {
    position.current.set(spawnX, elevation + (spawn?.cameraHeight ?? EYE_HEIGHT), spawnZ);
    camera.position.copy(position.current);
    camera.rotation.order = "YXZ";
    camera.rotation.set(spawn?.cameraPitch ?? 0, spawn?.cameraYaw ?? firstFrameYaw ?? 0, spawn?.cameraRoll ?? 0);
  }, [camera, elevation, spawnX, spawnZ, spawn?.cameraHeight, spawn?.cameraPitch, spawn?.cameraYaw, spawn?.cameraRoll, firstFrameYaw]);

  useEffect(() => {
    if (!paused) position.current.copy(camera.position);
  }, [camera, paused]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const direction = KEY_MAP[event.code];
      if (direction) pressedKeys.add(direction);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      const direction = KEY_MAP[event.code];
      if (direction) pressedKeys.delete(direction);
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      pressedKeys.clear();
    };
  }, []);

  const forward = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  const moveDir = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    if (paused) {
      if (walk) walk.current = null;
      return;
    }

    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    right.crossVectors(forward, camera.up).normalize();

    moveDir.set(0, 0, 0);
    if (pressedKeys.has("forward")) moveDir.add(forward);
    if (pressedKeys.has("backward")) moveDir.sub(forward);
    if (pressedKeys.has("right")) moveDir.add(right);
    if (pressedKeys.has("left")) moveDir.sub(right);

    const request = walk?.current;
    let walking = false;
    if (moveDir.lengthSq() > 0) {
      if (walk) walk.current = null; // a key press cancels a click-to-move
      moveDir.normalize().multiplyScalar(MOVE_SPEED * delta);
    } else if (request) {
      const step = stepToward({ x: position.current.x, z: position.current.z }, request, prefersReducedMotion() ? Infinity : MOVE_SPEED * delta);
      moveDir.set(step.x - position.current.x, 0, step.z - position.current.z);
      walking = !step.arrived;
      if (step.arrived) {
        if (walk) walk.current = null;
        if (request.yaw !== undefined) camera.rotation.y = request.yaw;
        request.onArrive?.();
      }
    }

    if (moveDir.lengthSq() === 0) return;
    const beforeX = position.current.x;
    const beforeZ = position.current.z;
    const moved = moveWithWalls({ x: beforeX, z: beforeZ }, { dx: moveDir.x, dz: moveDir.z }, walls, PLAYER_RADIUS);
    position.current.x = THREE.MathUtils.clamp(moved.x, limits.minX, limits.maxX);
    position.current.z = THREE.MathUtils.clamp(moved.z, limits.minZ, limits.maxZ);

    // A click-to-move that a wall or the room bounds keeps from advancing is abandoned, not pushed against forever.
    if (walking && walk && Math.hypot(position.current.x - beforeX, position.current.z - beforeZ) < 0.0005) walk.current = null;

    camera.position.x = position.current.x;
    camera.position.z = position.current.z;
  });

  return null;
}
