"use client";

interface GalleryCeilingStructureProps {
  width: number;
  depth: number;
  elevation: number;
  centerX?: number;
  centerZ?: number;
}

const BEAM_COLOR = "#85888b";
const TRACK_COLOR = "#17191c";

export function GalleryCeilingStructure({ width, depth, elevation, centerX = 0, centerZ = 0 }: GalleryCeilingStructureProps) {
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
          intensity={2.4}
          distance={lampDistance}
          decay={2}
        />
      )))}
    </group>
  );
}
