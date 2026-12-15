"use client";

import { useContext } from "react";
import { ceilingRuns } from "./ceiling-layout";
import { ShowroomContext } from "./showroom-lighting";

interface GalleryCeilingStructureProps {
  width: number;
  depth: number;
  elevation: number;
  centerX?: number;
  centerZ?: number;
}

const BEAM_COLOR = "#85888b";
const TRACK_COLOR = "#17191c";
const POINT_LIGHT_INTENSITY = 2.4;

export function GalleryCeilingStructure({ width, depth, elevation, centerX = 0, centerZ = 0 }: GalleryCeilingStructureProps) {
  const intensityScale = useContext(ShowroomContext)?.pointLightIntensityScale ?? 1;
  const beamY = elevation - 0.12;
  const trackY = elevation - 0.3;
  const beamXs = [-width / 3, 0, width / 3];
  const beamZs = [-depth / 3, 0, depth / 3];
  const trackZs = [-depth * 0.22, depth * 0.22];
  const lampDistance = Math.max(width, depth) * 0.75;

  return (
    <group position={[centerX, 0, centerZ]}>
      {beamXs.map((x) => (
        <mesh key={`crossbeam:${x}`} position={[x, beamY, 0]} receiveShadow>
          <boxGeometry args={[0.18, 0.22, depth]} />
          <meshStandardMaterial color={BEAM_COLOR} roughness={0.96} />
        </mesh>
      ))}
      {beamZs.map((z) => (
        <mesh key={`crossbeam:${z}`} position={[0, beamY, z]} receiveShadow>
          <boxGeometry args={[width, 0.22, 0.18]} />
          <meshStandardMaterial color={BEAM_COLOR} roughness={0.96} />
        </mesh>
      ))}
      {trackZs.map((z) => (
        <group key={`track:${z}`} position={[0, trackY, z]}>
          <mesh>
            <boxGeometry args={[width * 0.86, 0.045, 0.055]} />
            <meshStandardMaterial color={TRACK_COLOR} metalness={0.55} roughness={0.4} />
          </mesh>
          {[-width * 0.28, 0, width * 0.28].map((x) => (
            <mesh key={`spot:${x}`} position={[x, -0.1, 0]}>
              <cylinderGeometry args={[0.045, 0.075, 0.14, 12]} />
              <meshStandardMaterial color={TRACK_COLOR} metalness={0.35} roughness={0.5} />
            </mesh>
          ))}
        </group>
      ))}
      {trackZs.flatMap((z) => [-width * 0.28, width * 0.28].map((x) => (
        <pointLight
          key={`light:${x}:${z}`}
          position={[x, elevation - 0.5, z]}
          color="#fff2df"
          intensity={POINT_LIGHT_INTENSITY * intensityScale}
          distance={lampDistance}
          decay={2}
        />
      )))}
    </group>
  );
}


/** Ceiling fixtures clipped to custom room shapes, including concave rooms. */
export function CustomGalleryCeilingStructure({ points, elevation }: { points: [number, number][]; elevation: number }) {
  const intensityScale = useContext(ShowroomContext)?.pointLightIntensityScale ?? 1;
  const beams = [0, 1].flatMap((axis) => [1 / 3, 1 / 2, 2 / 3].flatMap((fraction) => ceilingRuns(points, axis as 0 | 1, fraction)));
  const tracks = [0.28, 0.72].flatMap((fraction) => ceilingRuns(points, 0, fraction));
  const lamps = tracks.flatMap((run) => [0.22, 0.5, 0.78].map((fraction) => [run.start[0] + (run.end[0] - run.start[0]) * fraction, run.start[1]] as [number, number])).slice(0, 12);
  return (
    <group>
      {beams.map((run, index) => (
        <mesh key={`beam:${index}`} position={[(run.start[0] + run.end[0]) / 2, elevation - 0.12, (run.start[1] + run.end[1]) / 2]} receiveShadow>
          <boxGeometry args={[Math.max(0.18, run.end[0] - run.start[0]), 0.22, Math.max(0.18, run.end[1] - run.start[1])]} />
          <meshStandardMaterial color={BEAM_COLOR} roughness={0.96} />
        </mesh>
      ))}
      {tracks.map((run, index) => (
        <mesh key={`track:${index}`} position={[(run.start[0] + run.end[0]) / 2, elevation - 0.3, run.start[1]]}>
          <boxGeometry args={[run.end[0] - run.start[0], 0.045, 0.055]} />
          <meshStandardMaterial color={TRACK_COLOR} metalness={0.55} roughness={0.4} />
        </mesh>
      ))}
      {lamps.map(([x, z], index) => (
        <group key={`lamp:${index}`} position={[x, elevation - 0.4, z]}>
          <mesh><cylinderGeometry args={[0.045, 0.075, 0.14, 12]} /><meshStandardMaterial color={TRACK_COLOR} metalness={0.35} roughness={0.5} /></mesh>
          {index % 3 !== 1 ? <pointLight position={[0, -0.1, 0]} color="#fff2df" intensity={POINT_LIGHT_INTENSITY * intensityScale} distance={12} decay={2} /> : null}
        </group>
      ))}
    </group>
  );
}
