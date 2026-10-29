"use client";

import { useMemo, useRef, useState } from "react";
import { useCursor } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Object3D, Quaternion, Vector3, type SpotLight } from "three";
import { getGalleryArtworkSlot } from "@atelier/contracts";
import type { PlacedArtwork } from "./ExhibitionLiveScene";
import { artworkLightLayout, hasStackedArtworks, type ArtworkLightingMode } from "./artwork-light-layout";
import { isClickDelta } from "./viewer-input";

const UP = new Vector3(0, 1, 0);

/** Each fixture has its own visitor-controlled switch, initially off. */
export function ArtworkGalleryLights({ artworks, elevation = 0, interactive = true, mode = "auto", modesByWallId }: { artworks: PlacedArtwork[]; elevation?: number; interactive?: boolean; mode?: ArtworkLightingMode | "auto"; modesByWallId?: Readonly<Record<string, ArtworkLightingMode>> }) {
  const layouts = useMemo(() => {
    const slots = artworks.flatMap(({ placement }) => { const slot = getGalleryArtworkSlot(placement.wallId); return slot ? [slot] : []; });
    return artworks.flatMap(({ placement, artwork }) => {
    const slot = getGalleryArtworkSlot(placement.wallId);
    const resolvedMode = modesByWallId?.[placement.wallId ?? ""] ?? (mode === "auto" ? slot && hasStackedArtworks(slot, slots) ? "source" : "fixture" : mode);
    return slot ? [{ ...artworkLightLayout({ ...slot, center: [placement.positionX, placement.positionY, placement.positionZ] }, elevation), mode: resolvedMode, artworkId: artwork.id, placementId: placement.id }] : [];
  }); }, [artworks, elevation, mode, modesByWallId]);
  if (!layouts.length) return null;
  return <group name="Artwork gallery lighting">
    {layouts.map(layout => layout.mode === "fixture" ? <ArtworkLamp key={layout.placementId} layout={layout} interactive={interactive} /> : null)}
    <ArtworkLightSources layouts={layouts.filter(layout => layout.mode === "source")} />
  </group>;
}

/** Always enabled, without meshes or hit targets. Bound the GPU light count in dense rooms. */
function ArtworkLightSources({ layouts }: { layouts: ReturnType<typeof artworkLightLayout>[] }) {
  const targets = useMemo(() => Array.from({ length: 8 }, () => new Object3D()), []);
  const lights = useRef<(SpotLight | null)[]>([]);
  const lastUpdate = useRef(-Infinity);
  const direction = useMemo(() => new Vector3(), []);
  useFrame(({ camera, clock }) => {
    if (clock.elapsedTime - lastUpdate.current < 0.15) return;
    lastUpdate.current = clock.elapsedTime;
    camera.getWorldDirection(direction);
    const nearest = layouts.map(layout => {
      const offset = layout.target.clone().sub(camera.position);
      const distance = offset.lengthSq();
      return { layout, distance, priority: distance * (offset.normalize().dot(direction) > 0 ? 1 : 5) };
    }).filter(item => item.distance < 225).sort((a, b) => a.priority - b.priority).slice(0, 8);
    lights.current.forEach((light, index) => {
      if (!light) return;
      const item = nearest[index];
      light.intensity = item ? item.layout.intensity * Math.min(1, (225 - item.distance) / 56) : 0;
      if (!item) return;
      light.position.copy(item.layout.position);
      light.angle = item.layout.angle;
      light.distance = item.layout.distance;
      targets[index].position.copy(item.layout.target);
      targets[index].updateMatrixWorld();
    });
  });
  if (!layouts.length) return null;
  return <group name="Always-on artwork light sources">
    {targets.map((target, index) => <group key={index}>
      <primitive object={target} />
      <spotLight ref={light => { lights.current[index] = light; }} target={target} color="#ffe0ae" intensity={0} penumbra={0.75} decay={2} castShadow={false} />
    </group>)}
  </group>;
}

function ArtworkLamp({ layout, interactive }: { layout: ReturnType<typeof artworkLightLayout>; interactive: boolean }) {
  const [on, setOn] = useState(false);
  const [hovered, setHovered] = useState(false);
  const target = useMemo(() => new Object3D(), []);
  useCursor(interactive && hovered);
  function toggle(event: ThreeEvent<MouseEvent>) {
    event.stopPropagation();
    if (interactive && isClickDelta(event.delta)) setOn(value => !value);
  }
      const direction = layout.target.clone().sub(layout.position).normalize();
      const arm = layout.position.clone().sub(layout.mount);
      const midpoint = layout.position.clone().add(layout.mount).multiplyScalar(0.5);
      return <group name="Artwork lamp switch" onClick={toggle} onPointerOver={event => { event.stopPropagation(); setHovered(true); }} onPointerOut={() => setHovered(false)}>
        {/* A larger invisible target makes the small fixture usable with touch. */}
        <mesh position={layout.position}>
          <sphereGeometry args={[0.18, 8, 6]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
        <mesh position={midpoint} quaternion={new Quaternion().setFromUnitVectors(UP, arm.clone().normalize())}>
          <cylinderGeometry args={[0.012, 0.012, arm.length(), 6]} />
          <meshStandardMaterial color="#d5d1c7" metalness={0.45} roughness={0.4} />
        </mesh>
        <mesh position={layout.position} quaternion={new Quaternion().setFromUnitVectors(UP, direction.clone().negate())}>
          <cylinderGeometry args={[0.045, 0.055, 0.14, 10]} />
          <meshStandardMaterial color="#dedbd3" metalness={0.45} roughness={0.38} />
        </mesh>
        <mesh position={layout.position.clone().addScaledVector(direction, 0.072)} quaternion={new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), direction)}>
          <circleGeometry args={[0.043, 10]} />
          <meshBasicMaterial color={on ? "#ffe4b0" : hovered && interactive ? "#969084" : "#57534c"} toneMapped={false} />
        </mesh>
        {on && <>
          <primitive object={target} position={layout.target} />
          <spotLight position={layout.position} target={target} color="#ffe0ae" intensity={layout.intensity} angle={layout.angle} distance={layout.distance} penumbra={0.65} decay={2} castShadow={false} />
        </>}
      </group>;
}
