"use client";

import { stairConnection, stairFootprint, pointInPolygon } from "@atelier/contracts";
import type { ExhibitionSceneDoor, ExhibitionSceneLevel, ExhibitionSceneStair, ExhibitionSceneStyle, ExhibitionSceneWindow, SceneWall } from "@atelier/contracts";
import { useLoader, type ThreeEvent } from "@react-three/fiber";
import { Billboard, Text } from "@react-three/drei";
import { Box3, TextureLoader, Vector3, type Object3D, type Texture } from "three";
import { Suspense, useContext, useEffect, useMemo } from "react";
import { CeilingMesh } from "./CeilingMesh";
import { isClickDelta } from "./exhibition/viewer-input";
import { DoorMesh } from "./DoorMesh";
import { GalleryCeilingStructure, CustomGalleryCeilingStructure } from "./GalleryCeilingStructure";
import { Lighting } from "./Lighting";
import { RoomFloor } from "./RoomFloor";
import { WallMesh } from "./WallMesh";
import { StaircaseMesh } from "./StaircaseMesh";
import { useConcreteTexture } from "./concrete-texture";
import { axisAlignedRectangle, galleryWindowForType } from "./gallery-window";
import { deriveRoofLoops, type DerivedRoofLoop } from "./roof-geometry";
import { materialPropertiesFor, resolveSceneStyle } from "./scene-style";
import { configureSurfaceTexture, surfaceWallpaperTextureSource } from "./surface-textures";
import { getExhibitionRoomOption, type DecorItem } from "../exhibitions/exhibition-room-options";
import { useGalleryModel } from "./use-gallery-model";

import { FitzPaintingModeContext } from "./fitz-painting-mode";
import { neutralizeFitzPaintings } from "./fitz-neutral-paintings";
import { neutralizeAtlasPaintings } from "./premade-neutral-paintings";
import paintingMaskFiles from "./premade-painting-masks.json";
import { preserveBakedModelMaterials } from "./premade-baked-materials";
import { lightRoundGalleryMaterials } from "./gallery-lit-baked-materials";
import { PREMADE_FLOOR_NAME, disposePremadeFloor } from "./exhibition/premade-floor";

const PREMADE_ROOM_NONSTRUCTURAL_NODES = /^(ambientlight.*|board|logo.*|sign|exit_sign|start|occupancy_.*|splash_.*|bench.*|fixtures_ovg_.*|lightfixtures|artistpanels.*|rails|inlay|props_ceiling|extinguisher|radiators|sun_.*|t_daylight_glow|daylight_ovg_glow|f_.*|cube)$/i;

interface PremadeRoomModelProps { path: string; elevation: number; templateId?: string; neutralPaintings?: boolean; }

function PremadeRoomModel(props: PremadeRoomModelProps) {
  const files: Record<string, string> | undefined = paintingMaskFiles[props.templateId as keyof typeof paintingMaskFiles];
  return props.neutralPaintings && files ? <AtlasRoomModel {...props} files={files} /> : <LoadedPremadeRoomModel {...props} />;
}

function AtlasRoomModel({ files, ...props }: PremadeRoomModelProps & { files: Record<string, string> }) {
  const textures = useLoader(TextureLoader, Object.values(files));
  const masks = useMemo(() => new Map(Object.keys(files).map((name, index) => {
    const texture = textures[index];
    texture.flipY = false;
    texture.needsUpdate = true;
    return [name, texture] as const;
  })), [files, textures]);
  return <LoadedPremadeRoomModel {...props} paintingMasks={masks} />;
}

function LoadedPremadeRoomModel({ path, elevation, templateId, neutralPaintings = false, paintingMasks }: PremadeRoomModelProps & { paintingMasks?: ReadonlyMap<string, Texture> }) {
  const { scene } = useGalleryModel(path);
  const model = useMemo(() => {
    const copy = scene.clone(true);
    const option = getExhibitionRoomOption(templateId);
    copy.scale.multiplyScalar(option?.modelScale ?? 1);
    const remove: Object3D[] = [];
    copy.traverse((node) => {
      if (option?.hiddenModelNodes?.includes(node.name.replaceAll(" ", "_")) || !option?.preserveModelContent && PREMADE_ROOM_NONSTRUCTURAL_NODES.test(node.name)) remove.push(node);
    });
    remove.forEach((node) => node.parent?.remove(node));
    copy.updateMatrixWorld(true);

    const bounds = new Box3().setFromObject(copy);
    const center = bounds.getCenter(new Vector3());
    const origin = option?.modelOrigin ?? [center.x, bounds.min.y, center.z];
    copy.position.x -= origin[0];
    copy.position.y -= origin[1];
    copy.position.z -= origin[2];
    const disposeMaterials = paintingMasks ? neutralizeAtlasPaintings(copy, paintingMasks) : neutralPaintings && templateId === "gallery-3-fitz-favourites" ? neutralizeFitzPaintings(copy) : () => undefined;
    const disposeBakedMaterials = preserveBakedModelMaterials(copy, option?.unlitModelMaterials);
    const disposeLitMaterials = templateId === "vr-gallery-round-baked" ? lightRoundGalleryMaterials(copy) : () => undefined;
    return { object: copy, disposeMaterials: () => { disposeLitMaterials(); disposeMaterials(); disposeBakedMaterials(); } };
  }, [scene, templateId, neutralPaintings, paintingMasks]);
  useEffect(() => () => { disposePremadeFloor(model.object); model.disposeMaterials(); }, [model]);

  return <group position={[0, elevation, 0]}><primitive name={PREMADE_FLOOR_NAME} object={model.object} userData={{ ...model.object.userData, roomTemplateId: templateId }} dispose={null} /></group>;
}

function DecorModel({ file, position, scale, rotationY = 0 }: DecorItem) {
  const { scene } = useGalleryModel(`/pre-made-models/decor/${file}`);
  const model = useMemo(() => {
    const copy = scene.clone(true);
    copy.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(copy);
    const center = bounds.getCenter(new Vector3());
    copy.position.set(-center.x, -bounds.min.y, -center.z);
    return copy;
  }, [scene]);

  return <group position={[position[0], 0, position[1]]} rotation-y={rotationY} scale={scale}><primitive object={model} dispose={null} /></group>;
}

interface ExhibitionSceneRendererProps {
  neutralPaintings?: boolean;
  level: ExhibitionSceneLevel;
  levels?: ExhibitionSceneLevel[];
  activeLevelId?: string;
  walls: SceneWall[];
  placementOnlyWallIds?: string[];
  doors?: ExhibitionSceneDoor[];
  windows?: ExhibitionSceneWindow[];
  stairs?: ExhibitionSceneStair[];
  templateId?: string;
  style?: ExhibitionSceneStyle;
  roofLoops?: DerivedRoofLoop[];
  showCeilings?: boolean;
  waitForAssets?: boolean;
  selectedWallId?: string | null;
  onSelectWall?: (wallId: string) => void;
  onStairWalk?: (event: ThreeEvent<MouseEvent>) => void;
  onSelectStructure?: (kind: "door" | "window" | "stair", id: string) => void;
  onPaintWallpaper?: (wallId: string) => void;
  wallDrawingEnabled?: boolean;
  onWallPointerMove?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
  onWallPointerDown?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
  onBeginWallEndpointDrag?: (wallId: string, endpoint: "start" | "end") => void;
  openDoorIds?: ReadonlySet<string>;
  onDoorToggle?: (doorId: string) => void;
  doorInteractionsEnabled?: boolean;
}

export function ExhibitionSceneRenderer({
  neutralPaintings = false,
  level,
  levels: previewLevels,
  activeLevelId = level.id,
  walls,
  placementOnlyWallIds = [],
  doors = [],
  windows,
  stairs = [],
  templateId,
  style,
  roofLoops: providedRoofLoops,
  showCeilings = true,
  waitForAssets = false,
  selectedWallId,
  onSelectWall,
  onSelectStructure,
  onStairWalk,
  onPaintWallpaper,
  wallDrawingEnabled = false,
  onWallPointerMove,
  onWallPointerDown,
  onBeginWallEndpointDrag,
  openDoorIds = new Set<string>(),
  onDoorToggle,
  doorInteractionsEnabled = false,
}: ExhibitionSceneRendererProps) {
  const editorNeutralPaintings = useContext(FitzPaintingModeContext);
  const sceneStyle = useMemo(() => resolveSceneStyle(style, templateId), [style, templateId]);
  const roomOption = getExhibitionRoomOption(templateId);
  const modelFile = roomOption?.modelFile;
  const placementOnlyWallIdSet = new Set(placementOnlyWallIds);
  const wallMaterial = materialPropertiesFor(sceneStyle.wallMaterial);
  const floorMaterial = materialPropertiesFor(sceneStyle.floorMaterial);
  const ceilingMaterial = materialPropertiesFor(sceneStyle.ceilingMaterial ?? sceneStyle.wallMaterial);
  const levels = useMemo(() => previewLevels?.length ? previewLevels : [level], [level, previewLevels]);
  const sceneWalls = useMemo(
    () => walls.map((wall) => ({
      ...wall,
      levelId: "levelId" in wall && typeof wall.levelId === "string" ? wall.levelId : level.id,
    })),
    [level.id, walls],
  );
  const derivedRoofLoops = useMemo(
    () => deriveRoofLoops({ levels, walls: sceneWalls }),
    [levels, sceneWalls],
  );
  const roofLoops = providedRoofLoops ?? derivedRoofLoops;
  const windowsToRender = useMemo(() => (windows ?? []).flatMap((window) => {
    const wall = walls.find((candidate) => candidate.id === window.wallId);
    const geometry = wall ? galleryWindowForType(wall, window.type, window.along) : null;
    return geometry ? [{ ...geometry, id: window.id }] : [];
  }), [walls, windows]);
  const concreteTexture = useConcreteTexture(true);
  const [wallpaperWall, wallpaperFloor, wallpaperCeiling] = useLoader(TextureLoader, [
    surfaceWallpaperTextureSource(sceneStyle.wallWallpaper),
    surfaceWallpaperTextureSource(sceneStyle.floorWallpaper),
    surfaceWallpaperTextureSource(sceneStyle.ceilingWallpaper),
  ]);
  [wallpaperWall, wallpaperFloor, wallpaperCeiling].forEach(configureSurfaceTexture);
  const wallWallpaperSources = useMemo(() => {
    const sources = [...new Set(sceneWalls.flatMap((wall) => wall.wallpaper ? [surfaceWallpaperTextureSource(wall.wallpaper)] : []))];
    return sources.length ? sources : [surfaceWallpaperTextureSource(null)];
  }, [sceneWalls]);
  const wallWallpaperTextures = useLoader(TextureLoader, wallWallpaperSources);
  wallWallpaperTextures.forEach(configureSurfaceTexture);
  const wallWallpaperBySource = new Map(wallWallpaperSources.map((source, index) => [source, wallWallpaperTextures[index]]));

  return (
    <>
      <color attach="background" args={[sceneStyle.environmentColor]} />
      <Lighting templateId={templateId} style={sceneStyle} />
      {modelFile ? waitForAssets ? <PremadeRoomModel neutralPaintings={neutralPaintings || editorNeutralPaintings} templateId={templateId} path={`/pre-made-models/${modelFile}`} elevation={levels[0]?.elevation ?? level.elevation} /> : <Suspense fallback={null}><PremadeRoomModel neutralPaintings={neutralPaintings || editorNeutralPaintings} templateId={templateId} path={`/pre-made-models/${modelFile}`} elevation={levels[0]?.elevation ?? level.elevation} /></Suspense> : null}
      {roomOption?.decor ? waitForAssets ? <group position={[0, levels[0]?.elevation ?? level.elevation, 0]}>{roomOption.decor.map((item, index) => <DecorModel key={`${item.file}-${index}`} {...item} />)}</group> : <Suspense fallback={null}><group position={[0, levels[0]?.elevation ?? level.elevation, 0]}>{roomOption.decor.map((item, index) => <DecorModel key={`${item.file}-${index}`} {...item} />)}</group></Suspense> : null}
      <group>
        {levels.map((sceneLevel, index) => {
          const isEditingLevel = sceneLevel.id === activeLevelId;
          const editorMode = Boolean(onSelectWall || onSelectStructure || wallDrawingEnabled || onPaintWallpaper);
          const isHighlightedLevel = Boolean(editorMode && previewLevels && previewLevels.length > 1 && isEditingLevel);
          const floorOpacity = editorMode && previewLevels && previewLevels.length > 1 && index > 0 ? 0.2 : 1;
          const levelWalls = sceneWalls.filter((wall) => wall.levelId === sceneLevel.id);
          const levelWallIds = new Set(levelWalls.map((wall) => wall.id));
          const levelDoors = doors.filter((door) => door.levelId === sceneLevel.id);
          const levelWindows = windowsToRender.filter((window) => levelWallIds.has(window.wallId));
          const levelRoofLoops = roofLoops.filter((loop) => loop.levelId === sceneLevel.id);
          const stairScene = { levels, walls: sceneWalls, stairs };
          const connected = stairs.filter((stair) => stairConnection(stairScene, stair));
          const holesFor = (loop: DerivedRoofLoop, outgoing: boolean) => connected.filter((stair) => (outgoing ? stair.levelId : stair.toLevelId) === sceneLevel.id).map((stair) => stairFootprint(stair)).filter((points) => points.every((point) => pointInPolygon(point, loop.points)));
          const floors: DerivedRoofLoop[] = levelRoofLoops.length ? levelRoofLoops : modelFile && sceneLevel.id === levels[0]?.id ? [] : [{ levelId: sceneLevel.id, wallIds: [], points: [[-sceneLevel.floor.width / 2, -sceneLevel.floor.depth / 2], [sceneLevel.floor.width / 2, -sceneLevel.floor.depth / 2], [sceneLevel.floor.width / 2, sceneLevel.floor.depth / 2], [-sceneLevel.floor.width / 2, sceneLevel.floor.depth / 2]], minimumWallHeight: 0, ceilingElevation: sceneLevel.elevation }];


          return (
            <group key={sceneLevel.id}>
              {floors.map((loop, floorIndex) => <RoomFloor key={`floor-${floorIndex}`} loop={loop} holes={holesFor(loop, false)} elevation={sceneLevel.elevation} color={sceneStyle.floorColor} map={sceneStyle.floorWallpaper ? wallpaperFloor : concreteTexture} selected={isHighlightedLevel} opacity={floorOpacity} {...floorMaterial} />)}
              {levelRoofLoops.length ? levelRoofLoops.map((loop) => {
                const rectangle = axisAlignedRectangle(loop.points);
                const ceilingHoles = holesFor(loop, true);
                return (
                  <group key={`${loop.levelId}:${loop.wallIds.join("|")}`}>
                    {showCeilings ? (
                      <>
                        <CeilingMesh loop={loop} holes={ceilingHoles} color={sceneStyle.ceilingColor} map={sceneStyle.ceilingWallpaper ? wallpaperCeiling : concreteTexture} {...ceilingMaterial} />
                        {ceilingHoles.length ? null : rectangle ? <GalleryCeilingStructure {...rectangle} elevation={loop.ceilingElevation} /> : <CustomGalleryCeilingStructure points={loop.points} elevation={loop.ceilingElevation} />}
                      </>
                    ) : null}
                  </group>
                );
              }) : null}

              {levelWalls.map((wall) => (
                <WallMesh
                  key={wall.id}
                  wall={wall}
                  placementOnly={placementOnlyWallIdSet.has(wall.id)}
                  doors={levelDoors.filter((door) => door.wallId === wall.id)}
                  windows={levelWindows.filter((window) => window.wallId === wall.id)}
                  wallColor={sceneStyle.wallColor}
                  wallpaperMap={wall.wallpaper ? wallWallpaperBySource.get(surfaceWallpaperTextureSource(wall.wallpaper)) : sceneStyle.wallWallpaper ? wallpaperWall : undefined}
                  onPaintWallpaper={isEditingLevel && onPaintWallpaper ? () => onPaintWallpaper(wall.id) : undefined}
                  allowPointerThrough={isEditingLevel && wallDrawingEnabled}
                  baseY={sceneLevel.elevation}
                  selected={isEditingLevel && wall.id === selectedWallId}
                  onSelectWindow={isEditingLevel && onSelectStructure ? (id) => onSelectStructure("window", id) : undefined}
                  onSelect={isEditingLevel && onSelectWall ? () => onSelectWall(wall.id) : undefined}
                  onWallPointerMove={isEditingLevel ? onWallPointerMove : undefined}
                  onWallPointerDown={isEditingLevel ? onWallPointerDown : undefined}
                  onBeginEndpointDrag={isEditingLevel && onBeginWallEndpointDrag ? (endpoint) => onBeginWallEndpointDrag(wall.id, endpoint) : undefined}
                  {...wallMaterial}
                />
              ))}

              {levelDoors.map((door) => {
                const wall = levelWalls.find((candidate) => candidate.id === door.wallId);
                return wall ? (
                  <group key={door.id}
                    onPointerDown={isEditingLevel && onSelectStructure ? (event) => { if (event.button === 0 && !event.altKey) event.stopPropagation(); } : undefined}
                    onClick={isEditingLevel && onSelectStructure ? (event) => { if (event.button !== 0 || event.altKey || !isClickDelta(event.delta)) return; event.stopPropagation(); onSelectStructure("door", door.id); } : undefined}><DoorMesh
                    door={door}
                    wall={wall}
                    levelWalls={levelWalls}
                    baseY={sceneLevel.elevation}
                    open={openDoorIds.has(door.id)}
                    interactive={isEditingLevel && doorInteractionsEnabled}
                    onToggle={onDoorToggle}
                  /></group>
                ) : null;
              })}
              {stairs.filter((stair) => stair.levelId === sceneLevel.id).map((stair) => <group key={stair.id}
                    onPointerDown={isEditingLevel && onSelectStructure ? (event) => { if (event.button === 0 && !event.altKey) event.stopPropagation(); } : undefined}
                    onClick={(isEditingLevel && onSelectStructure) || onStairWalk ? (event) => { if (event.button !== 0 || event.altKey || !isClickDelta(event.delta)) return; event.stopPropagation(); if (isEditingLevel && onSelectStructure) onSelectStructure("stair", stair.id); else onStairWalk?.(event); } : undefined}><StaircaseMesh stair={stair} elevation={sceneLevel.elevation} rise={stairConnection(stairScene, stair)?.rise} /></group>)}
              {editorMode && levels.length > 1 ? (
                <Billboard position={[0, sceneLevel.elevation + 0.1, 0]}>
                  <Text
                    anchorX="center"
                    anchorY="middle"
                    color={isHighlightedLevel ? "#38bdf8" : "white"}
                    fontSize={0.55}
                    outlineColor="#0f172a"
                    outlineWidth={0.025}
                  >
                    {index === 0 ? "Ground Floor" : `Level ${index}`}
                  </Text>
                </Billboard>
              ) : null}
            </group>
          );
        })}
      </group>
    </>
  );
}
