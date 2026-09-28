"use client";

import { EXHIBITION_BUILDER_ROOM_TEMPLATE_ID } from "@atelier/contracts";
import type { ExhibitionSceneDoor, ExhibitionSceneLevel, ExhibitionSceneStair, ExhibitionSceneStyle, ExhibitionSceneWindow, SceneWall } from "@atelier/contracts";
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
  templateId?: string;
  width?: number;
  depth?: number;
  elevation?: number;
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
  templateId = EXHIBITION_BUILDER_ROOM_TEMPLATE_ID,
  width,
  depth,
  elevation = 0,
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
  const roomWidth = Math.max(width ?? ROOM_WIDTH, roomOption?.dimensionsMeters?.[0] ?? 0);
  const roomDepth = Math.max(depth ?? ROOM_DEPTH, roomOption?.dimensionsMeters?.[2] ?? 0);
  const level = useMemo<ExhibitionSceneLevel>(() => ({
    id: "room",
    name: "Room",
    elevation,
    floor: { width: roomWidth, depth: roomDepth },
  }), [elevation, roomDepth, roomWidth]);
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
      level={level}
      walls={walls}
      doors={doors}
      windows={windows}
      stairs={stairs}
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
