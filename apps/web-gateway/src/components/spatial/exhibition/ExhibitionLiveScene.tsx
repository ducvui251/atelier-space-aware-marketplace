"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_GUIDED_CAMERA_HEIGHT, VIEWER_RADIUS, type Artwork, type ExhibitionViewerSpawn, type ExhibitionPlacement, type ExhibitionSceneDoor, type ExhibitionSceneGuidedPoint, type ExhibitionSceneImagePlacement, type ExhibitionSceneStair, type ExhibitionSceneStyle, type ExhibitionSceneWindow, type SceneWall } from "@atelier/contracts";
import { ViewerPointerLockControls } from "./ViewerPointerLockControls";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ROOM_DEPTH, ROOM_WIDTH, RoomEnvironment } from "../RoomEnvironment";
import { ArtworkMesh } from "../ArtworkMesh";
import { Player } from "./Player";
import { ViewerInputController } from "./ViewerInputController";
import { availabilityLabel, canSelectWork, initialYaw, resolveWalkTarget, walkBoundsFromSurfaces, type WalkRequest } from "./viewer-input";
import { prefersReducedMotion } from "./reduced-motion";
import { collisionWallsForDoors } from "../door-geometry";
import { getExhibitionRoomOption } from "../../exhibitions/exhibition-room-options";

const METERS_PER_CM = 0.01;
const DEGREES_TO_RADIANS = Math.PI / 180;

export interface PlacedArtwork {
  placement: ExhibitionPlacement;
  artwork: Artwork;
}

export interface GuidedTourTarget {
  point: ExhibitionSceneGuidedPoint & { position: [number, number] };
  nextPosition?: [number, number];
}

function GuidedTourCamera({ target, elevation }: { target: GuidedTourTarget | null; elevation: number }) {
  const { camera } = useThree();
  const transition = useRef<{
    fromPosition: THREE.Vector3;
    toPosition: THREE.Vector3;
    fromQuaternion: THREE.Quaternion;
    toQuaternion: THREE.Quaternion;
    elapsed: number;
  } | null>(null);

  const pointId = target?.point.id;
  const x = target?.point.position[0];
  const z = target?.point.position[1];
  const cameraYaw = target?.point.cameraYaw;
  const cameraPitch = target?.point.cameraPitch;
  const cameraRoll = target?.point.cameraRoll;
  const cameraHeight = target?.point.cameraHeight ?? DEFAULT_GUIDED_CAMERA_HEIGHT;
  const nextX = target?.nextPosition?.[0];
  const nextZ = target?.nextPosition?.[1];

  useEffect(() => {
    if (!pointId || x === undefined || z === undefined) return;
    const y = elevation + cameraHeight;
    const toPosition = new THREE.Vector3(x, y, z);
    const lookObject = new THREE.Object3D();
    lookObject.position.copy(toPosition);
    if (cameraYaw !== undefined || cameraPitch !== undefined || cameraRoll !== undefined) {
      lookObject.rotation.order = "YXZ";
      lookObject.rotation.set(cameraPitch ?? 0, cameraYaw ?? 0, cameraRoll ?? 0);
    } else {
      const lookAt = nextX !== undefined && nextZ !== undefined
        ? new THREE.Vector3(nextX, y, nextZ)
        : new THREE.Vector3(0, y, 0);
      if (lookAt.distanceToSquared(toPosition) < 0.1) lookAt.z -= 1;
      lookObject.lookAt(lookAt);
    }
    transition.current = {
      fromPosition: camera.position.clone(),
      toPosition,
      fromQuaternion: camera.quaternion.clone(),
      toQuaternion: lookObject.quaternion,
      elapsed: 0,
    };
  }, [camera, cameraHeight, cameraPitch, cameraRoll, cameraYaw, elevation, pointId, x, z, nextX, nextZ]);

  useFrame((_, delta) => {
    const motion = transition.current;
    if (!motion) return;
    motion.elapsed += delta;
    const progress = prefersReducedMotion() ? 1 : Math.min(motion.elapsed / 1.25, 1);
    const eased = progress * progress * (3 - 2 * progress);
    camera.position.lerpVectors(motion.fromPosition, motion.toPosition, eased);
    camera.quaternion.slerpQuaternions(motion.fromQuaternion, motion.toQuaternion, eased);
    if (progress >= 1) transition.current = null;
  });

  return null;
}

interface ExhibitionLiveSceneProps {
  viewerSpawn?: ExhibitionViewerSpawn;
  roomTemplateId?: string;
  roomWidth?: number;
  roomDepth?: number;
  levelElevation?: number;
  levelId?: string;
  wallColor?: string;
  wallSegments?: SceneWall[];
  doors?: ExhibitionSceneDoor[];
  windows?: ExhibitionSceneWindow[];
  stairs?: ExhibitionSceneStair[];
  style?: ExhibitionSceneStyle;
  imagePlacements?: ExhibitionSceneImagePlacement[];
  placedArtworks: PlacedArtwork[];
  onLockChange?: (locked: boolean) => void;
  onArtworkSelect?: (artwork: Artwork) => void;
  guidedTourTarget?: GuidedTourTarget | null;
  /** Freezes WASD movement, e.g. while an artwork detail panel is open. */
  paused?: boolean;
  ready?: boolean;
  /** The work whose spotlight is open; its frame stays lit in the room. */
  selectedArtworkId?: string | null;
  /** Pointer lock ("Immersive") mode: mouse-look instead of drag-to-look and click-to-move. */
  immersive?: boolean;
  /** Filled with a function that starts a walk to a spot (used by the Works list). */
  walkApi?: { current: ((request: WalkRequest) => void) | null };
}

/**
 * Phase 7: renders a published exhibition's real artwork placements (real
 * position/rotation/scale per ExhibitionPlacement), unlike ExhibitionScene
 * (the /exhibitions/demo spike, which uses a fixed 3-slot layout).
 */
export function ExhibitionLiveScene({
  viewerSpawn,
  roomTemplateId = "white-cube",
  roomWidth,
  roomDepth,
  levelElevation = 0,
  levelId,
  wallColor,
  wallSegments,
  doors,
  windows,
  stairs,
  style,
  imagePlacements,
  placedArtworks,
  onLockChange,
  onArtworkSelect,
  guidedTourTarget = null,
  paused = false,
  ready = true,
  immersive = false,
  walkApi,
  selectedArtworkId = null,
}: ExhibitionLiveSceneProps) {
  const [openDoorIds, setOpenDoorIds] = useState<Set<string>>(() => new Set());
  const [locked, setLocked] = useState(false);
  const walk = useRef<WalkRequest | null>(null);
  const modelDimensions = getExhibitionRoomOption(roomTemplateId)?.dimensionsMeters;
  // A pre-made model's own footprint wins so a small room (e.g. 6 m wide) isn't walkable out to the default 10 m box.
  const resolvedRoomWidth = modelDimensions?.[0] ?? roomWidth ?? ROOM_WIDTH;
  const resolvedRoomDepth = modelDimensions?.[2] ?? roomDepth ?? ROOM_DEPTH;
  const spawnX = viewerSpawn?.position[0] ?? 0;
  const spawnZ = viewerSpawn?.position[1] ?? 2.5;
  // Enter facing the art instead of whatever the camera happened to point at (an explicit viewer-start yaw still wins in Player).
  const firstFrameYaw = useMemo(() => initialYaw(
    { x: spawnX, z: spawnZ },
    [...placedArtworks.map(({ placement }) => ({ x: placement.positionX, z: placement.positionZ })), ...(imagePlacements ?? []).map((image) => ({ x: image.positionX, z: image.positionZ }))],
  ), [imagePlacements, placedArtworks, spawnX, spawnZ]);
  const collisionWalls = useMemo(() => collisionWallsForDoors(wallSegments, doors, openDoorIds), [doors, openDoorIds, wallSegments]);
  // A pre-made model's wall faces bound the visitor; its outer box (roomWidth/Depth) is wider than the walls.
  const walkBounds = useMemo(() => walkBoundsFromSurfaces(getExhibitionRoomOption(roomTemplateId)?.placementSurfaces, VIEWER_RADIUS) ?? {
    minX: -(resolvedRoomWidth / 2 - VIEWER_RADIUS),
    maxX: resolvedRoomWidth / 2 - VIEWER_RADIUS,
    minZ: -(resolvedRoomDepth / 2 - VIEWER_RADIUS),
    maxZ: resolvedRoomDepth / 2 - VIEWER_RADIUS,
  }, [resolvedRoomDepth, resolvedRoomWidth, roomTemplateId]);
  const limits = useMemo(() => ({
    bounds: walkBounds,
    radius: VIEWER_RADIUS,
    walls: (collisionWalls ?? []).map((wall) => ({ start: wall.start, end: wall.end, thickness: wall.thickness })),
  }), [collisionWalls, walkBounds]);

  const { camera: sceneCamera } = useThree();
  useEffect(() => {
    if (!walkApi) return undefined;
    // Same clamping as a floor click, so a spot behind a wall or outside the room cannot leave the walk hanging.
    walkApi.current = (request) => {
      const spot = resolveWalkTarget({ x: sceneCamera.position.x, z: sceneCamera.position.z }, request, limits);
      walk.current = { ...request, x: spot.x, z: spot.z };
    };
    return () => { walkApi.current = null; };
  }, [limits, sceneCamera, walkApi]);

  function toggleDoor(doorId: string) {
    setOpenDoorIds((current) => {
      const next = new Set(current);
      if (next.has(doorId)) next.delete(doorId);
      else next.add(doorId);
      return next;
    });
  }

  return (
    <>
      {ready && immersive && !guidedTourTarget ? (
        <ViewerPointerLockControls
          onLock={() => { setLocked(true); onLockChange?.(true); }}
          onUnlock={() => { setLocked(false); onLockChange?.(false); }}
        />
      ) : null}

      <GuidedTourCamera target={guidedTourTarget} elevation={levelElevation} />

      <Player spawn={viewerSpawn} paused={!ready || paused || Boolean(guidedTourTarget)} elevation={levelElevation} roomWidth={resolvedRoomWidth} roomDepth={resolvedRoomDepth} wallSegments={wallSegments} doors={doors} openDoorIds={openDoorIds} walk={walk} firstFrameYaw={firstFrameYaw} bounds={walkBounds} />
      <ViewerInputController enabled={ready && !paused && !guidedTourTarget && !immersive} elevation={levelElevation} walk={walk} limits={limits} />

      <RoomEnvironment
        waitForAssets
        templateId={roomTemplateId}
        width={resolvedRoomWidth}
        depth={resolvedRoomDepth}
        elevation={levelElevation}
        levelId={levelId}
        wallColor={wallColor}
        wallSegments={wallSegments}
        doors={doors}
        windows={windows}
        stairs={stairs}
        openDoorIds={openDoorIds}
        onDoorToggle={toggleDoor}
        doorInteractionsEnabled={ready && !paused && !guidedTourTarget}
        style={style}
      />

      {placedArtworks.map(({ placement, artwork }) => (
        <ArtworkMesh
          key={placement.id}
          wallId={placement.wallId}
          position={[placement.positionX, levelElevation + placement.positionY, placement.positionZ]}
          rotation={[
            placement.rotationX * DEGREES_TO_RADIANS,
            placement.rotationY * DEGREES_TO_RADIANS,
            placement.rotationZ * DEGREES_TO_RADIANS,
          ]}
          widthMeters={artwork.widthCm * METERS_PER_CM * placement.scale}
          heightMeters={artwork.heightCm * METERS_PER_CM * placement.scale}
          imageUrl={artwork.imageUrl}
          statusLabel={availabilityLabel(artwork.availability)}
          selected={artwork.id === selectedArtworkId}
          onSelect={
            onArtworkSelect
              ? () => {
                  if (canSelectWork({ paused, immersive, locked })) onArtworkSelect(artwork);
                }
              : undefined
          }
        />
      ))}
      {imagePlacements?.map((image) => (
        <ArtworkMesh
          key={`uploaded-${image.id}`}
          wallId={image.wallId}
          position={[image.positionX, levelElevation + image.positionY, image.positionZ]}
          rotation={[(image.rotationX ?? 0) * DEGREES_TO_RADIANS, image.rotationY * DEGREES_TO_RADIANS, (image.rotationZ ?? 0) * DEGREES_TO_RADIANS]}
          widthMeters={image.widthMeters}
          heightMeters={image.heightMeters}
          imageUrl={image.imageUrl}
          frameColor="#2a2622"
        />
      ))}
    </>
  );
}
