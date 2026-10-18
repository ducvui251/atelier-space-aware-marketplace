"use client";

import { EXHIBITION_BUILDER_ROOM_TEMPLATE_ID } from "@atelier/contracts";
import type { ExhibitionSceneDocument, ExhibitionSceneDoor, ExhibitionSceneLevel, ExhibitionSceneStair, ExhibitionSceneStyle, ExhibitionSceneWindow, SceneWall } from "@atelier/contracts";
import { useMemo } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { ExhibitionSceneRenderer } from "./ExhibitionSceneRenderer";
import { createExhibitionBoxWalls, EXHIBITION_BOX_DEPTH, EXHIBITION_BOX_HEIGHT, EXHIBITION_BOX_WIDTH } from "./exhibition-box";
import { resolveSceneStyle } from "./scene-style";
import { getExhibitionRoomOption } from "../exhibitions/exhibition-room-options";

export const ROOM_WIDTH = EXHIBITION_BOX_WIDTH;
export const ROOM_DEPTH = EXHIBITION_BOX_DEPTH;
export const ROOM_HEIGHT = EXHIBITION_BOX_HEIGHT;

interface RoomEnvironmentProps {
  neutralPaintings?: boolean;
  scene?: ExhibitionSceneDocument;
  onStairWalk?: (event: ThreeEvent<MouseEvent>) => void;
  templateId?: string;
  waitForAssets?: boolean;
  width?: number;
  depth?: number;
  elevation?: number;
  levelId?: string;
  wallColor?: string;
  wallSegments?: SceneWall[];
  doors?: ExhibitionSceneDoor[];
  windows?: ExhibitionSceneWindow[];
  stairs?: ExhibitionSceneStair[];
  openDoorIds?: ReadonlySet<string>;
  onDoorToggle?: (doorId: string) => void;
  doorInteractionsEnabled?: boolean;
  style?: ExhibitionSceneStyle;
  onWallPointerMove?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
  onWallPointerDown?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
}

/** Adapts the legacy rectangular room props to the shared scene renderer. */
export function RoomEnvironment({
  scene, onStairWalk, neutralPaintings,
  waitForAssets = false,
  templateId = EXHIBITION_BUILDER_ROOM_TEMPLATE_ID,
  width,
  depth,
  elevation = 0,
  levelId = "room",
  wallColor,
  wallSegments,
  doors,
  windows,
  stairs,
  openDoorIds,
  onDoorToggle,
  doorInteractionsEnabled,
  style,
  onWallPointerMove,
  onWallPointerDown,
}: RoomEnvironmentProps) {
  const roomOption = getExhibitionRoomOption(templateId);
  const roomWidth = roomOption?.dimensionsMeters?.[0] ?? width ?? ROOM_WIDTH;
  const roomDepth = roomOption?.dimensionsMeters?.[2] ?? depth ?? ROOM_DEPTH;
  const level = useMemo<ExhibitionSceneLevel>(() => ({
    id: levelId,
    name: "Room",
    elevation,
    floor: { width: roomWidth, depth: roomDepth },
  }), [levelId, elevation, roomDepth, roomWidth]);
  const walls = useMemo(
    () => wallSegments === undefined ? roomOption?.modelFile ? [] : createExhibitionBoxWalls(roomWidth, roomDepth, ROOM_HEIGHT) : wallSegments,
    [roomDepth, roomOption?.modelFile, roomWidth, wallSegments],
  );
  const resolvedStyle = useMemo(() => {
    const sceneStyle = resolveSceneStyle(style, templateId);
    return wallColor ? { ...sceneStyle, wallColor } : sceneStyle;
  }, [style, templateId, wallColor]);

  return (
    <ExhibitionSceneRenderer
      neutralPaintings={neutralPaintings ?? !scene?.builtinArtworks}
      waitForAssets={waitForAssets}
      level={scene?.levels.find((item) => item.id === levelId) ?? level}
      levels={scene?.levels}
      walls={scene?.walls ?? walls}
      doors={scene?.doors ?? doors}
      windows={scene?.windows ?? windows}
      stairs={scene?.stairs ?? stairs}
      onStairWalk={onStairWalk}
      templateId={templateId}
      style={resolvedStyle}
      showCeilings={!roomOption?.modelFile}
      openDoorIds={openDoorIds}
      onDoorToggle={onDoorToggle}
      doorInteractionsEnabled={doorInteractionsEnabled}
      onWallPointerMove={onWallPointerMove}
      onWallPointerDown={onWallPointerDown}
    />
  );
}
