"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { DerivedRoofLoop } from "./roof-geometry";

interface RoomFloorProps {
  loop: DerivedRoofLoop;
  elevation?: number;
  color: string;
  roughness: number;
  metalness: number;
  map?: THREE.Texture | null;
  selected?: boolean;
  opacity?: number;
  holes?: [number, number][][];
}

export function RoomFloor({ loop, elevation = 0, color, roughness, metalness, map, selected = false, opacity = 1, holes = [] }: RoomFloorProps) {
  const geometry = useMemo(() => {
    const firstPoint = loop.points[0];
    if (!firstPoint) return null;
    const shape = new THREE.Shape();
    shape.moveTo(firstPoint[0], -firstPoint[1]);
    loop.points.slice(1).forEach((point) => shape.lineTo(point[0], -point[1]));
    shape.closePath();
    for (const points of holes) {
      const hole = new THREE.Path();
      hole.moveTo(points[0][0], -points[0][1]);
      points.slice(1).forEach((point) => hole.lineTo(point[0], -point[1]));
      hole.closePath();
      shape.holes.push(hole);
    }
    return new THREE.ShapeGeometry(shape);
  }, [loop.points, holes]);

  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;

  return (
    <mesh geometry={geometry} position={[0, elevation - 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <meshStandardMaterial color={selected ? "#1489ff" : color} map={selected ? undefined : map ?? undefined} side={THREE.DoubleSide} roughness={roughness} metalness={metalness} transparent={selected || opacity < 1} opacity={selected ? 0.42 : opacity} depthWrite={!selected && opacity === 1} />
    </mesh>
  );
}
