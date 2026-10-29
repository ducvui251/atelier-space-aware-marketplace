"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ROOM_DEPTH, ROOM_WIDTH } from "../RoomEnvironment";
import { VIEWER_RADIUS, type ExhibitionSceneDocument, type ExhibitionViewerSpawn, type ExhibitionSceneDoor, type SceneWall } from "@atelier/contracts";
import { createStairNavigation, type StairNavigationPosition } from "./stair-navigation";
import { collisionWallsForDoors } from "../door-geometry";
import { prefersReducedMotion } from "./reduced-motion";
import { moveWithWalls, stepToward, type Bounds, type WalkRequest, type WallSegment } from "./viewer-input";
import { getPremadeFloor, walkPremadeFloor, type PremadeFloor } from "./premade-floor";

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
  scene?: ExhibitionSceneDocument;
  onLevelChange?: (levelId: string) => void;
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
  /** A pre-made room model's wall faces (not scene walls); they block on the first level. */
  modelWalls?: WallSegment[];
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
export function Player({ scene, onLevelChange, spawn, paused = false, elevation = 0, roomWidth = ROOM_WIDTH, roomDepth = ROOM_DEPTH, wallSegments, doors, openDoorIds = new Set<string>(), modelWalls, walk, firstFrameYaw, bounds }: PlayerProps) {
  const { camera, scene: renderedScene } = useThree();
  const floor = useRef<PremadeFloor | null>(null);
  const ground = useRef(elevation);
  const position = useRef(new THREE.Vector3(0, elevation + EYE_HEIGHT, 2.5));
  const navigation = useRef<StairNavigationPosition>({ x: 0, z: 2.5, elevation, levelId: spawn?.levelId ?? scene?.activeLevelId ?? "room" });
  const moveInScene = useMemo(() => scene ? createStairNavigation(scene, openDoorIds, modelWalls) : null, [scene, openDoorIds, modelWalls]);

  const limits: Bounds = bounds ?? { minX: -(roomWidth / 2 - PLAYER_RADIUS), maxX: roomWidth / 2 - PLAYER_RADIUS, minZ: -(roomDepth / 2 - PLAYER_RADIUS), maxZ: roomDepth / 2 - PLAYER_RADIUS };
  const collisionWalls = useMemo(() => collisionWallsForDoors(wallSegments, doors, openDoorIds), [doors, openDoorIds, wallSegments]);
  const walls = useMemo(() => [...(collisionWalls ?? []).map((wall) => ({ start: wall.start, end: wall.end, thickness: wall.thickness })), ...modelWalls ?? []], [collisionWalls, modelWalls]);
  const spawnX = spawn?.position[0] ?? 0;
  const spawnZ = spawn?.position[1] ?? 2.5;

  useEffect(() => {
    position.current.set(spawnX, elevation + (spawn?.cameraHeight ?? EYE_HEIGHT), spawnZ);
    floor.current = null;
    ground.current = elevation;
    const levelId = spawn?.levelId ?? scene?.activeLevelId ?? "room";
    navigation.current = { x: spawnX, z: spawnZ, levelId, elevation };
    onLevelChange?.(levelId);
    camera.position.copy(position.current);
    camera.rotation.order = "YXZ";
    camera.rotation.set(spawn?.cameraPitch ?? 0, spawn?.cameraYaw ?? firstFrameYaw ?? 0, spawn?.cameraRoll ?? 0);
  }, [camera, elevation, spawnX, spawnZ, spawn?.cameraHeight, spawn?.cameraPitch, spawn?.cameraYaw, spawn?.cameraRoll, firstFrameYaw, spawn?.levelId, scene?.activeLevelId, onLevelChange]);

  useEffect(() => {
    if (!paused) {
      position.current.copy(camera.position);
      if (floor.current) ground.current = floor.current.height(camera.position.x, camera.position.z, camera.position.y - (spawn?.cameraHeight ?? EYE_HEIGHT), true) ?? ground.current;
      navigation.current = { ...navigation.current, x: camera.position.x, z: camera.position.z };
      if (scene && !navigation.current.stairId) {
        const nearest = [...scene.levels].sort((a, b) => Math.abs(a.elevation - (camera.position.y - (spawn?.cameraHeight ?? EYE_HEIGHT))) - Math.abs(b.elevation - (camera.position.y - (spawn?.cameraHeight ?? EYE_HEIGHT))))[0];
        if (nearest) { navigation.current = { x: camera.position.x, z: camera.position.z, levelId: nearest.id, elevation: nearest.elevation }; onLevelChange?.(nearest.id); }
      }
    }
  }, [camera, paused, scene, onLevelChange, spawn?.cameraHeight]);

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
    // Authored multi-level scenes retain their existing stair navigation.
    const modelFloor = !scene?.stairs?.length ? getPremadeFloor(renderedScene) : null;
    if (modelFloor && floor.current !== modelFloor) {
      floor.current = modelFloor;
      ground.current = modelFloor.height(position.current.x, position.current.z, elevation, true) ?? elevation;
      position.current.y = ground.current + (spawn?.cameraHeight ?? EYE_HEIGHT);
      camera.position.y = position.current.y;
    }
    if (paused) {
      if (walk) walk.current = null;
      return;
    }
    if (modelFloor) camera.position.y = THREE.MathUtils.damp(camera.position.y, ground.current + (spawn?.cameraHeight ?? EYE_HEIGHT), 12, delta);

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

    }

    const finishWalk = () => {
      if (!request || Math.hypot(position.current.x - request.x, position.current.z - request.z) > 0.001) return;
      if (walk) walk.current = null;
      if (request.yaw !== undefined) camera.rotation.y = request.yaw;
      request.onArrive?.();
    };
    if (moveDir.lengthSq() === 0) { finishWalk(); return; }
    const beforeX = position.current.x;
    const beforeZ = position.current.z;
    if (modelFloor) {
      const moved = moveWithWalls({ x: beforeX, z: beforeZ }, { dx: moveDir.x, dz: moveDir.z }, walls, PLAYER_RADIUS);
      const supported = walkPremadeFloor(modelFloor, { x: beforeX, z: beforeZ, elevation: ground.current }, {
        x: THREE.MathUtils.clamp(moved.x, limits.minX, limits.maxX),
        z: THREE.MathUtils.clamp(moved.z, limits.minZ, limits.maxZ),
      });
      position.current.x = supported.x;
      position.current.z = supported.z;
      ground.current = supported.elevation;
    } else if (moveInScene) {
      const before = navigation.current;
      const moved = moveInScene(before, {
        dx: THREE.MathUtils.clamp(before.x + moveDir.x, limits.minX, limits.maxX) - before.x,
        dz: THREE.MathUtils.clamp(before.z + moveDir.z, limits.minZ, limits.maxZ) - before.z,
      });
      navigation.current = moved;
      position.current.set(moved.x, moved.elevation + (spawn?.cameraHeight ?? EYE_HEIGHT), moved.z);
      if (moved.levelId !== before.levelId) onLevelChange?.(moved.levelId);
    } else {
      const moved = moveWithWalls({ x: beforeX, z: beforeZ }, { dx: moveDir.x, dz: moveDir.z }, walls, PLAYER_RADIUS);
      position.current.x = THREE.MathUtils.clamp(moved.x, limits.minX, limits.maxX);
      position.current.z = THREE.MathUtils.clamp(moved.z, limits.minZ, limits.maxZ);
    }
    finishWalk();

    // A click-to-move that a wall or the room bounds keeps from advancing is abandoned, not pushed against forever.
    if ((walking || request) && walk && Math.hypot(position.current.x - beforeX, position.current.z - beforeZ) < 0.0005) walk.current = null;

    camera.position.x = position.current.x;
    camera.position.z = position.current.z;
    if (moveInScene && !modelFloor) camera.position.y = position.current.y;
  });

  return null;
}
