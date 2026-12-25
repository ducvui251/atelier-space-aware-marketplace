"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Group, Mesh, MeshBasicMaterial } from "three";
import { getStairPlacementError, stairConnection, type ExhibitionDecorationKind, type ExhibitionDoorType, type ExhibitionSceneDocument, type ExhibitionSceneLevel, type ExhibitionSceneStairType, type ExhibitionSceneWindowType, type SceneWall } from "@atelier/contracts";
import { doorOpening, wallLength } from "@/components/spatial/door-geometry";
import { galleryWindowForType } from "@/components/spatial/gallery-window";
import { getWallMeshTransform } from "@/components/spatial/wall-geometry";
import { StaircaseMesh } from "@/components/spatial/StaircaseMesh";
import { PlacedDecorations } from "@/components/spatial/exhibition/PlacedDecorations";
import { clampPointToWorkspace, doorPlacement, snapPoint, stairPlacement, windowPlacement, type Point2D } from "./editor-state";
import { decorationAt } from "./decoration-placement";
import { lightAtWallPoint } from "./light-placement";

export type PlacementTool =
  | { kind: "door"; type: ExhibitionDoorType }
  | { kind: "window"; type: ExhibitionSceneWindowType }
  | { kind: "stair"; type: ExhibitionSceneStairType }
  | { kind: "decoration"; type: ExhibitionDecorationKind }
  | { kind: "light" };

export type PlacementTarget =
  | { kind: "floor"; point: Point2D }
  | { kind: "wall"; wallId: string; point: [number, number, number] };

const PREVIEW_ID = "placement-preview";
const PREVIEW_COLOR = "#60a5fa";
const PREVIEW_OPACITY = 0.32;

function Ghost({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null);
  useLayoutEffect(() => {
    const material = new MeshBasicMaterial({ color: PREVIEW_COLOR, transparent: true, opacity: PREVIEW_OPACITY, depthWrite: false });
    const restore: (() => void)[] = [];
    group.current?.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const { material: original, castShadow, receiveShadow } = object;
      object.material = material;
      object.castShadow = false;
      object.receiveShadow = false;
      restore.push(() => {
        object.material = original;
        object.castShadow = castShadow;
        object.receiveShadow = receiveShadow;
      });
    });
    return () => {
      restore.forEach((restoreMesh) => restoreMesh());
      material.dispose();
    };
  }, []);
  return <group ref={group}>{children}</group>;
}

export function PlacementPreview({ tool, target, scene, level, walls }: { tool: PlacementTool; target: PlacementTarget; scene: ExhibitionSceneDocument; level: ExhibitionSceneLevel; walls: SceneWall[] }) {
  if (target.kind === "floor") {
    if (tool.kind === "decoration") {
      const decoration = decorationAt(tool.type, level.id, target.point, PREVIEW_ID);
      return <Ghost key={tool.type}><PlacedDecorations decorations={[decoration]} levels={[level]} /></Ghost>;
    }
    if (tool.kind === "stair") {
      const stair = stairPlacement(scene, level, clampPointToWorkspace(snapPoint(target.point)), tool.type, PREVIEW_ID);
      if (getStairPlacementError(scene, stair)) return null;
      const rise = stairConnection(scene, stair)?.rise;
      return <Ghost key={tool.type}><StaircaseMesh stair={stair} elevation={level.elevation} rise={rise} /></Ghost>;
    }
    return null;
  }

  if (tool.kind === "light") {
    const wall = walls.find((item) => item.id === target.wallId);
    if (!wall) return null;
    const { position } = lightAtWallPoint(wall, walls, target.point, level.elevation);
    return <mesh position={[position[0], level.elevation + position[1], position[2]]}>
      <sphereGeometry args={[0.15, 12, 8]} />
      <meshBasicMaterial color="#ffe0ae" transparent opacity={PREVIEW_OPACITY} depthWrite={false} />
    </mesh>;
  }
  if (tool.kind !== "door" && tool.kind !== "window") return null;
  const wall = scene.walls.find((item) => item.id === target.wallId && item.levelId === level.id);
  if (!wall) return null;
  const transform = getWallMeshTransform(wall, level.elevation);
  if (!transform) return null;
  const length = wallLength(wall);
  const dx = (wall.end[0] - wall.start[0]) / length;
  const dz = (wall.end[1] - wall.start[1]) / length;
  const along = (target.point[0] - wall.start[0]) * dx + (target.point[2] - wall.start[1]) * dz;
  let opening;
  if (tool.kind === "door") {
    const door = doorPlacement(scene, wall, along, tool.type, PREVIEW_ID);
    if (!door) return null;
    const bounds = doorOpening(wall, door);
    opening = { along: door.along, width: bounds.end - bounds.start, height: bounds.height, bottom: 0 };
  } else {
    const window = windowPlacement(scene, wall, along, tool.type, PREVIEW_ID);
    if (!window) return null;
    opening = galleryWindowForType(wall, window.type, window.along);
  }
  if (!opening) return null;
  return <mesh
    position={[wall.start[0] + dx * opening.along, level.elevation + opening.bottom + opening.height / 2, wall.start[1] + dz * opening.along]}
    rotation={transform.rotation}
  >
    <boxGeometry args={[opening.width, opening.height, wall.thickness + 0.025]} />
    <meshBasicMaterial color={PREVIEW_COLOR} transparent opacity={PREVIEW_OPACITY} depthWrite={false} />
  </mesh>;
}
