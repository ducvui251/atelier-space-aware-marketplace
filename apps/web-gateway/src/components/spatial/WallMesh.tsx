"use client";

import { getGalleryArtworkSlot, gallerySlotTransform, type ExhibitionSceneDoor, type SceneWall } from "@atelier/contracts";
import type { ThreeEvent } from "@react-three/fiber";
import { getWallMeshTransform } from "./wall-geometry";
import { doorOpening } from "./door-geometry";
import type { GalleryWindow } from "./gallery-window";
import { isClickDelta } from "./exhibition/viewer-input";
import { getWallTextureMaps } from "./concrete-texture";
import type { Texture } from "three";
import { GalleryPanelGeometry } from "./GalleryPanelGeometry";

interface WallMeshProps {
  wall: SceneWall;
  placementOnly?: boolean;
  wallColor: string;
  wallpaperMap?: Texture;
  onPaintWallpaper?: (wall: SceneWall) => void;
  selected?: boolean;
  onSelect?: () => void;
  onSelectWindow?: (id: string) => void;
  onWallPointerMove?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
  onWallPointerOut?: (wall: SceneWall) => void;
  onWallPointerDown?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
  allowPointerThrough?: boolean;
  onBeginEndpointDrag?: (endpoint: "start" | "end") => void;
  doors?: ExhibitionSceneDoor[];
  windows?: GalleryWindow[];
  baseY?: number;
  roughness?: number;
  metalness?: number;
}

/**
 * Renders a single wall segment as a 3D box.
 *
 * Computes length and rotation from start/end points:
 *   dx = end.x - start.x, dz = end.z - start.z
 *   length = sqrt(dx² + dz²)
 *   angle  = atan2(dz, dx)   — Y rotation so the wall faces along its axis
 *
 * Position is the midpoint. The wall is extruded upward from y=0.
 */
function WindowFrame({ window, wall }: { window: GalleryWindow; wall: SceneWall }) {
  const length = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
  const centerX = window.along - length / 2;
  const centerY = window.bottom + window.height / 2 - wall.height / 2;
  const frame = 0.07;
  const depth = wall.thickness + 0.06;
  const mullionCount = 5;
  const crossbarCount = 4;

  return (
    <group>
      <mesh position={[centerX, centerY, 0]}>
        <boxGeometry args={[window.width, window.height, wall.thickness * 0.6]} />
        <meshStandardMaterial color="#78909a" roughness={0.18} metalness={0.08} transparent opacity={0.28} depthWrite={false} side={2} />
      </mesh>
      {[-window.width / 2, window.width / 2].map((x) => (
        <mesh key={`frame-x:${x}`} position={[centerX + x, centerY, depth / 2]}>
          <boxGeometry args={[frame, window.height + frame, depth]} />
          <meshStandardMaterial color="#111315" metalness={0.45} roughness={0.42} />
        </mesh>
      ))}
      {[-window.height / 2, window.height / 2].map((y) => (
        <mesh key={`frame-y:${y}`} position={[centerX, centerY + y, depth / 2]}>
          <boxGeometry args={[window.width + frame, frame, depth]} />
          <meshStandardMaterial color="#111315" metalness={0.45} roughness={0.42} />
        </mesh>
      ))}
      {Array.from({ length: mullionCount - 1 }, (_, index) => {
        const x = -window.width / 2 + (window.width * (index + 1)) / mullionCount;
        return (
          <mesh key={`mullion:${index}`} position={[centerX + x, centerY, depth / 2]}>
            <boxGeometry args={[0.045, window.height, depth * 0.8]} />
            <meshStandardMaterial color="#111315" metalness={0.45} roughness={0.42} />
          </mesh>
        );
      })}
      {Array.from({ length: crossbarCount - 1 }, (_, index) => {
        const y = -window.height / 2 + (window.height * (index + 1)) / crossbarCount;
        return (
          <mesh key={`crossbar:${index}`} position={[centerX, centerY + y, depth / 2]}>
            <boxGeometry args={[window.width, 0.045, depth * 0.8]} />
            <meshStandardMaterial color="#111315" metalness={0.45} roughness={0.42} />
          </mesh>
        );
      })}
    </group>
  );
}

function EndpointHandle({
  position,
  endpoint,
  onBeginEndpointDrag,
}: {
  position: [number, number, number];
  endpoint: "start" | "end";
  onBeginEndpointDrag: (endpoint: "start" | "end") => void;
}) {
  return (
    <mesh
      position={position}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.button === 0 && event.altKey) return;
        onBeginEndpointDrag(endpoint);
      }}
    >
      <sphereGeometry args={[0.16, 16, 16]} />
      <meshStandardMaterial color="#f59e0b" />
    </mesh>
  );
}

export function WallMesh({ wall, placementOnly = false, wallColor, wallpaperMap, onPaintWallpaper, selected = false, onSelect, onSelectWindow, onWallPointerMove, onWallPointerOut, onWallPointerDown, allowPointerThrough = false, onBeginEndpointDrag, doors = [], windows = [], baseY = 0, roughness = 0.9, metalness = 0 }: WallMeshProps) {
  const slot = placementOnly ? getGalleryArtworkSlot(wall.id) : undefined;
  if (slot) {
    const transform = gallerySlotTransform(slot);
    return <mesh position={[transform.positionX, baseY + transform.positionY, transform.positionZ]} rotation={[transform.rotationX * Math.PI / 180, transform.rotationY * Math.PI / 180, transform.rotationZ * Math.PI / 180]}
      onPointerOut={onWallPointerOut ? () => onWallPointerOut(wall) : undefined}
      onPointerMove={onWallPointerMove ? (event) => { event.stopPropagation(); onWallPointerMove(event, wall); } : undefined}
      onPointerDown={onWallPointerDown ? (event) => { event.stopPropagation(); onWallPointerDown(event, wall); } : undefined}>
      <GalleryPanelGeometry width={slot.width} height={slot.height} outline={slot.outline} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} side={2} />
    </mesh>;
  }
  const transform = getWallMeshTransform(wall, baseY);
  if (!transform) return null;
  const wallTexture = getWallTextureMaps();

  const openings = doors
    .map((door) => doorOpening(wall, door))
    .filter((opening) => opening.end > opening.start)
    .sort((a, b) => a.start - b.start);
  const wallOpenings = openings.map((opening) => ({ start: opening.start, end: opening.end, bottom: 0, top: opening.height }));
  windows.forEach((window) => {
    const start = Math.max(0, window.along - window.width / 2);
    const end = Math.min(transform.length, window.along + window.width / 2);
    if (end > start) wallOpenings.push({ start, end, bottom: window.bottom, top: window.bottom + window.height });
  });

  const breakpoints = [...new Set([0, transform.length, ...wallOpenings.flatMap(({ start, end }) => [start, end])])].sort((a, b) => a - b);
  const wallPieces: Array<{ x: number; y: number; width: number; height: number }> = [];
  for (let index = 0; index < breakpoints.length - 1; index += 1) {
    const start = breakpoints[index];
    const end = breakpoints[index + 1];
    if (end - start < 0.001) continue;
    const middle = (start + end) / 2;
    const cuts = wallOpenings
      .filter((opening) => middle > opening.start && middle < opening.end)
      .map((opening) => ({ bottom: Math.max(0, opening.bottom), top: Math.min(wall.height, opening.top) }))
      .filter((opening) => opening.top > opening.bottom)
      .sort((a, b) => a.bottom - b.bottom);
    let y = 0;
    cuts.forEach((cut) => {
      if (cut.bottom > y) wallPieces.push({ x: middle, y: (y + cut.bottom) / 2 - wall.height / 2, width: end - start, height: cut.bottom - y });
      y = Math.max(y, cut.top);
    });
    if (y < wall.height) wallPieces.push({ x: middle, y: (y + wall.height) / 2 - wall.height / 2, width: end - start, height: wall.height - y });
  }
  if (!wallPieces.length && !wallOpenings.length) wallPieces.push({ x: transform.length / 2, y: 0, width: transform.length, height: wall.height });

  return (
    <>
      <group
        position={transform.position}
        rotation={transform.rotation}
        onClick={onSelect ? (event) => {
          if (event.button !== 0 || event.altKey || !isClickDelta(event.delta)) return;
          event.stopPropagation();
          onSelect();
        } : undefined}
        onPointerDown={allowPointerThrough || !(onSelect || onWallPointerDown || onPaintWallpaper) ? undefined : (event) => {
          if (event.button !== 0 || event.altKey) return;
          event.stopPropagation();
          onWallPointerDown?.(event, wall);
          onPaintWallpaper?.(wall);
        }}
        onPointerOut={onWallPointerOut ? () => onWallPointerOut(wall) : undefined}
        onPointerMove={onWallPointerMove ? (event) => {
          event.stopPropagation();
          onWallPointerMove(event, wall);
        } : undefined}
      >
        {wallPieces.map((piece, index) => (
          <mesh key={`${wall.id}:piece:${index}`} position={[piece.x - transform.length / 2, piece.y, 0]} receiveShadow castShadow>
            <boxGeometry args={[piece.width, piece.height, transform.size[2]]} />
            <meshStandardMaterial color={selected ? "#2563eb" : wallColor} map={wallpaperMap ?? wallTexture.map} bumpMap={wallTexture.bumpMap} bumpScale={0.018} side={2 /* THREE.DoubleSide */} roughness={roughness} metalness={metalness} transparent={placementOnly} opacity={placementOnly ? 0 : 1} depthWrite={!placementOnly} />
          </mesh>
        ))}
        {windows.map((window, index) => <group key={`${window.wallId}:${index}`}
          onPointerDown={onSelectWindow && window.id ? (event) => { if (event.button === 0 && !event.altKey) event.stopPropagation(); } : undefined}
          onClick={onSelectWindow && window.id ? (event) => { if (event.button !== 0 || event.altKey || !isClickDelta(event.delta)) return; event.stopPropagation(); onSelectWindow(window.id!); } : undefined}><WindowFrame window={window} wall={wall} /></group>)}
      </group>
      {selected && onBeginEndpointDrag ? (
        <>
          <EndpointHandle position={[wall.start[0], baseY + wall.height / 2, wall.start[1]]} endpoint="start" onBeginEndpointDrag={onBeginEndpointDrag} />
          <EndpointHandle position={[wall.end[0], baseY + wall.height / 2, wall.end[1]]} endpoint="end" onBeginEndpointDrag={onBeginEndpointDrag} />
        </>
      ) : null}
    </>
  );
}
