"use client";

import { getGroupExhibitionSlots, groupSlotWallId } from "@atelier/contracts";
import { useEffect, useMemo, useRef, useState } from "react";
import { VIEWER_RADIUS, type ExhibitionSceneDocument, type Artwork, type ExhibitionViewerSpawn, type ExhibitionPlacement, type ExhibitionSceneDoor, type ExhibitionSceneGuidedPoint, type ExhibitionSceneImagePlacement, type ExhibitionSceneStair, type ExhibitionSceneStyle, type ExhibitionSceneWindow, type SceneWall } from "@atelier/contracts";
import { ViewerPointerLockControls } from "./ViewerPointerLockControls";
import { useFrame, useThree } from "@react-three/fiber";
import { ROOM_DEPTH, ROOM_WIDTH, RoomEnvironment } from "../RoomEnvironment";
import { ArtworkMesh } from "../ArtworkMesh";
import { Player } from "./Player";
import { ViewerInputController } from "./ViewerInputController";
import { availabilityLabel, canSelectWork, initialYaw, resolveWalkTarget, surfaceWalls, walkBoundsFromSurfaces, type WalkRequest } from "./viewer-input";
import { GuidedTourCamera } from "./GuidedTourCamera";
import { collisionWallsForDoors } from "../door-geometry";
import { getExhibitionRoomOption } from "../../exhibitions/exhibition-room-options";
import { getGalleryArtworkSlot, gallerySlotTransform } from "@atelier/contracts";
import { GalleryPanelGeometry } from "../GalleryPanelGeometry";
import { isClickDelta } from "./viewer-input";
import { ArtworkGalleryLights } from "./ArtworkGalleryLights";
import { PlacedLights } from "./PlacedLights";
import { PlacedDecorations } from "./PlacedDecorations";
import { PerfProbe } from "./PerfProbe";
import { ShowroomContext, showroomCone } from "../showroom-lighting";

const METERS_PER_CM = 0.01;
const DEGREES_TO_RADIANS = Math.PI / 180;

export interface PlacedArtwork {
  placement: ExhibitionPlacement;
  artwork: Artwork;
  embedded?: boolean;
}

export interface GuidedTourTarget {
  point: Pick<ExhibitionSceneGuidedPoint, "id" | "cameraYaw" | "cameraPitch" | "cameraRoll" | "cameraHeight"> & { position: [number, number] };
  nextPosition?: [number, number];
}


interface ExhibitionLiveSceneProps {
  /** The viewer's light switch; also turns on the showroom downlights. Left out, the room is untouched. */
  lightsOn?: boolean;
  lightIntensityScale?: number;
  publicExhibition?: boolean;
  scene?: ExhibitionSceneDocument;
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
  /** Filled with a function that transitions to a viewing spot (used by the Works list). */
  walkApi?: { current: ((request: WalkRequest) => void) | null };
  /** Dev slot audit: a fixed camera, set every frame, in place of the visitor's movement and look controls. */
  cameraOverride?: CameraOverride;
}

export interface CameraOverride {
  position: [number, number, number];
  target: [number, number, number];
  near: number;
}

function FixedCamera({ position, target, near }: CameraOverride) {
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    const previousNear = camera.near;
    return () => { camera.near = previousNear; camera.updateProjectionMatrix(); };
  }, [camera]);
  useFrame(() => {
    camera.position.set(...position);
    camera.lookAt(...target);
    if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }
  });
  return null;
}

/**
 * Phase 7: renders a published exhibition's real artwork placements (real
 * position/rotation/scale per ExhibitionPlacement), unlike ExhibitionScene
 * (the /exhibitions/demo spike, which uses a fixed 3-slot layout).
 */
export function ExhibitionLiveScene({
  lightsOn,
  lightIntensityScale = 1,
  publicExhibition,
  scene,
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
  cameraOverride,
}: ExhibitionLiveSceneProps) {
  const [openDoorIds, setOpenDoorIds] = useState<Set<string>>(() => new Set());
  const [locked, setLocked] = useState(false);
  const walk = useRef<WalkRequest | null>(null);
  const [workTarget, setWorkTarget] = useState<WalkRequest | null>(null);
  const [visitorLevelId, setVisitorLevelId] = useState(viewerSpawn?.levelId ?? levelId ?? scene?.activeLevelId);
  const visitorLevel = scene?.levels.find((item) => item.id === visitorLevelId);
  const visitorElevation = visitorLevel?.elevation ?? levelElevation;
  const visitorWalls = useMemo(() => scene?.walls.filter((wall) => wall.levelId === visitorLevelId) ?? wallSegments, [scene, visitorLevelId, wallSegments]);
  const visitorDoors = useMemo(() => scene?.doors?.filter((door) => door.levelId === visitorLevelId) ?? doors, [scene, visitorLevelId, doors]);
  const artworkElevation = (wallId?: string | null) => scene?.levels.find((item) => item.id === scene.walls.find((wall) => wall.id === groupSlotWallId(wallId))?.levelId)?.elevation ?? levelElevation;
  const modelDimensions = getExhibitionRoomOption(roomTemplateId)?.dimensionsMeters;
  // A pre-made model's own footprint wins so a small room (e.g. 6 m wide) isn't walkable out to the default 10 m box.
  const resolvedRoomWidth = modelDimensions?.[0] ?? visitorLevel?.floor.width ?? roomWidth ?? ROOM_WIDTH;
  const resolvedRoomDepth = modelDimensions?.[2] ?? visitorLevel?.floor.depth ?? roomDepth ?? ROOM_DEPTH;
  const spawnX = viewerSpawn?.position[0] ?? 0;
  const spawnZ = viewerSpawn?.position[1] ?? 2.5;
  // Enter facing the art instead of whatever the camera happened to point at (an explicit viewer-start yaw still wins in Player).
  const firstFrameYaw = useMemo(() => initialYaw(
    { x: spawnX, z: spawnZ },
    [...placedArtworks.map(({ placement }) => ({ x: placement.positionX, z: placement.positionZ })), ...(imagePlacements ?? []).map((image) => ({ x: image.positionX, z: image.positionZ }))],
  ), [imagePlacements, placedArtworks, spawnX, spawnZ]);
  const collisionWalls = useMemo(() => collisionWallsForDoors(visitorWalls, visitorDoors, openDoorIds), [visitorDoors, openDoorIds, visitorWalls]);
  // A pre-made model's wall faces bound the visitor; its outer box (roomWidth/Depth) is wider than the walls.
  const walkBounds = useMemo(() => walkBoundsFromSurfaces(getExhibitionRoomOption(roomTemplateId)?.placementSurfaces, VIEWER_RADIUS) ?? {
    minX: -(resolvedRoomWidth / 2 - VIEWER_RADIUS),
    // The baked house's positive-X terrace extends beyond the centered interior dimensions.
    maxX: (roomTemplateId === "vr-gallery-house-baked" ? 9.25 : resolvedRoomWidth / 2) - VIEWER_RADIUS,
    minZ: -(resolvedRoomDepth / 2 - VIEWER_RADIUS),
    maxZ: resolvedRoomDepth / 2 - VIEWER_RADIUS,
  }, [resolvedRoomDepth, resolvedRoomWidth, roomTemplateId]);
  // A pre-made model's walls are not scene walls; its wall faces block the visitor on the first level, where the model sits.
  const modelWalls = useMemo(() => { const room = getExhibitionRoomOption(roomTemplateId); return room?.modelFile ? surfaceWalls(room.placementSurfaces) : []; }, [roomTemplateId]);
  const onModelLevel = !scene || visitorLevelId === scene.levels[0]?.id;
  const limits = useMemo(() => ({
    bounds: walkBounds,
    radius: VIEWER_RADIUS,
    walls: [...(collisionWalls ?? []).map((wall) => ({ start: wall.start, end: wall.end, thickness: wall.thickness })), ...onModelLevel ? modelWalls : []],
  }), [collisionWalls, walkBounds, modelWalls, onModelLevel]);

  const cones = useMemo(() => placedArtworks.flatMap(({ placement }) => {
    const slot = getGalleryArtworkSlot(placement.wallId);
    return slot ? [showroomCone({ ...slot, center: [placement.positionX, placement.positionY, placement.positionZ] }, levelElevation)] : [];
  }), [placedArtworks, levelElevation]);
  const showroom = useMemo(() => lightsOn === undefined ? null : {
    pointLightIntensityScale: lightsOn ? 1 : 0,
    lightIntensityScale,
    cones,
  }, [lightsOn, lightIntensityScale, cones]);

  const { camera: sceneCamera } = useThree();
  useEffect(() => {
    if (!walkApi) return undefined;
    // Same clamping as a floor click, so a spot behind a wall or outside the room cannot leave the walk hanging.
    walkApi.current = (request) => {
      const spot = resolveWalkTarget({ x: sceneCamera.position.x, z: sceneCamera.position.z }, request, limits);
      walk.current = null;
      setWorkTarget({ ...request, x: spot.x, z: spot.z });
    };
    return () => { walkApi.current = null; };
  }, [limits, sceneCamera, walkApi]);

  const cameraTarget = workTarget ? { point: { id: "work", position: [workTarget.x, workTarget.z] as [number, number], cameraYaw: workTarget.yaw, cameraPitch: 0, cameraRoll: 0, cameraHeight: !scene?.stairs?.length && getExhibitionRoomOption(roomTemplateId)?.modelFile ? viewerSpawn?.cameraHeight ?? 1.6 : sceneCamera.position.y - levelElevation } } : guidedTourTarget;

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
      {cameraOverride ? <FixedCamera {...cameraOverride} /> : <>
      {ready && immersive && !cameraTarget ? (
        <ViewerPointerLockControls
          onLock={() => { setLocked(true); onLockChange?.(true); }}
          onUnlock={() => { setLocked(false); onLockChange?.(false); }}
        />
      ) : null}

      <GuidedTourCamera useModelFloor={!scene?.stairs?.length} target={cameraTarget} elevation={levelElevation} onArrive={workTarget ? () => { setWorkTarget(null); workTarget.onArrive?.(); } : undefined} />

      <Player scene={scene} onLevelChange={setVisitorLevelId} spawn={viewerSpawn} paused={!ready || paused || Boolean(cameraTarget)} elevation={levelElevation} roomWidth={resolvedRoomWidth} roomDepth={resolvedRoomDepth} wallSegments={visitorWalls} doors={visitorDoors} openDoorIds={openDoorIds} modelWalls={modelWalls} walk={walk} firstFrameYaw={firstFrameYaw} bounds={walkBounds} />
      <ViewerInputController useModelFloor={!scene?.stairs?.length} enabled={ready && !paused && !cameraTarget && !immersive} elevation={visitorElevation} walk={walk} limits={limits} />
      </>}

      <ShowroomContext.Provider value={showroom}>
      <RoomEnvironment
        neutralPaintings={publicExhibition || !scene?.builtinArtworks}
        scene={scene}
        onStairWalk={ready && !paused && !cameraTarget ? (event) => { walk.current = { x: event.point.x, z: event.point.z }; } : undefined}
        waitForAssets
        templateId={roomTemplateId}
        width={resolvedRoomWidth}
        depth={resolvedRoomDepth}
        elevation={levelElevation}
        levelId={visitorLevelId ?? levelId}
        wallColor={wallColor}
        wallSegments={wallSegments}
        doors={doors}
        windows={windows}
        stairs={stairs}
        openDoorIds={openDoorIds}
        onDoorToggle={toggleDoor}
        doorInteractionsEnabled={ready && !paused && !cameraTarget}
        style={style}
      />
      </ShowroomContext.Provider>

      {publicExhibition && roomTemplateId !== "gallery-3-fitz-favourites" && getGroupExhibitionSlots(roomTemplateId ?? "", scene).map((slot) => {
        const wallId = slot.id;
        if (placedArtworks.some(work => work.placement.wallId === wallId)) return null;
        const t = gallerySlotTransform(slot);
        return <mesh key={wallId} position={[t.positionX, artworkElevation(wallId) + t.positionY, t.positionZ]} rotation={[t.rotationX * DEGREES_TO_RADIANS, t.rotationY * DEGREES_TO_RADIANS, t.rotationZ * DEGREES_TO_RADIANS]}>
          <GalleryPanelGeometry width={slot.width} height={slot.height} outline={slot.outline} />
          <meshBasicMaterial color="#c9c5bc" />
        </mesh>;
      })}
      <ArtworkGalleryLights artworks={placedArtworks} elevation={levelElevation} intensityScale={lightIntensityScale} />
      <PlacedLights lights={scene?.lights} levels={scene?.levels} on={lightsOn} intensityScale={lightIntensityScale} />
      <PlacedDecorations decorations={scene?.decorations} levels={scene?.levels} />
      <PerfProbe />
      {placedArtworks.map(({ placement, artwork, embedded }) => embedded ? (
        <mesh
          key={placement.id}
          position={[placement.positionX, artworkElevation(placement.wallId) + placement.positionY, placement.positionZ]}
          rotation={[0, placement.rotationY * DEGREES_TO_RADIANS, 0]}
          onClick={(event) => {
            if (!isClickDelta(event.delta) || !canSelectWork({ paused: paused || Boolean(cameraTarget), immersive, locked })) return;
            event.stopPropagation();
            onArtworkSelect?.(artwork);
          }}
        >
          <planeGeometry args={[getGalleryArtworkSlot(placement.wallId)?.width, getGalleryArtworkSlot(placement.wallId)?.height]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ) : (
        <ArtworkMesh
          key={placement.id}
          wallId={placement.wallId}
          position={[placement.positionX, artworkElevation(placement.wallId) + placement.positionY, placement.positionZ]}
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
                  if (canSelectWork({ paused: paused || Boolean(cameraTarget), immersive, locked })) onArtworkSelect(artwork);
                }
              : undefined
          }
        />
      ))}
      {imagePlacements?.map((image) => (
        <ArtworkMesh
          key={`uploaded-${image.id}`}
          wallId={image.wallId}
          position={[image.positionX, artworkElevation(image.wallId) + image.positionY, image.positionZ]}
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
