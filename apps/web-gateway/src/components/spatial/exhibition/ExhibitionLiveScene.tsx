"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_GUIDED_CAMERA_HEIGHT, type Artwork, type ExhibitionViewerSpawn, type ExhibitionPlacement, type ExhibitionSceneDoor, type ExhibitionSceneGuidedPoint, type ExhibitionSceneImagePlacement, type ExhibitionSceneStair, type ExhibitionSceneStyle, type ExhibitionSceneWindow, type SceneWall } from "@atelier/contracts";
import { ViewerPointerLockControls } from "./ViewerPointerLockControls";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ROOM_DEPTH, ROOM_WIDTH, RoomEnvironment } from "../RoomEnvironment";
import { ArtworkMesh } from "../ArtworkMesh";
import { Player } from "./Player";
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
    const progress = Math.min(motion.elapsed / 1.25, 1);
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
}: ExhibitionLiveSceneProps) {
  const [isLocked, setIsLocked] = useState(false);
  const [openDoorIds, setOpenDoorIds] = useState<Set<string>>(() => new Set());
  const modelDimensions = getExhibitionRoomOption(roomTemplateId)?.dimensionsMeters;
  // A pre-made model's own footprint wins so a small room (e.g. 6 m wide) isn't walkable out to the default 10 m box.
  const resolvedRoomWidth = modelDimensions?.[0] ?? roomWidth ?? ROOM_WIDTH;
  const resolvedRoomDepth = modelDimensions?.[2] ?? roomDepth ?? ROOM_DEPTH;

  function toggleDoor(doorId: string) {
    setOpenDoorIds((current) => {
      const next = new Set(current);
      if (next.has(doorId)) next.delete(doorId);
      else next.add(doorId);
      return next;
    });
  }

  const handleLockChange = (locked: boolean) => {
    setIsLocked(locked);
    onLockChange?.(locked);
  };

  return (
    <>
      {ready && !guidedTourTarget ? (
        <ViewerPointerLockControls
          onLock={() => handleLockChange(true)}
          onUnlock={() => handleLockChange(false)}
        />
      ) : null}

      <GuidedTourCamera target={guidedTourTarget} elevation={levelElevation} />

      <Player spawn={viewerSpawn} paused={!ready || paused || Boolean(guidedTourTarget)} elevation={levelElevation} roomWidth={resolvedRoomWidth} roomDepth={resolvedRoomDepth} wallSegments={wallSegments} doors={doors} openDoorIds={openDoorIds} />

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
          position={[placement.positionX, levelElevation + placement.positionY, placement.positionZ]}
          rotation={[
            placement.rotationX * DEGREES_TO_RADIANS,
            placement.rotationY * DEGREES_TO_RADIANS,
            placement.rotationZ * DEGREES_TO_RADIANS,
          ]}
          widthMeters={artwork.widthCm * METERS_PER_CM * placement.scale}
          heightMeters={artwork.heightCm * METERS_PER_CM * placement.scale}
          imageUrl={artwork.imageUrl}
          sold={artwork.availability !== "available"}
          onSelect={
            onArtworkSelect
              ? () => {
                  if (isLocked && !paused) onArtworkSelect(artwork);
                }
              : undefined
          }
        />
      ))}
      {imagePlacements?.map((image) => (
        <ArtworkMesh
          key={`uploaded-${image.id}`}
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
