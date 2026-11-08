"use client";

import { useMemo, useRef, useState, type MutableRefObject } from "react";
import { useCursor } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { Quaternion, Vector3, type Camera } from "three";
import { getGalleryArtworkSlot } from "@atelier/contracts";
import type { PlacedArtwork } from "./ExhibitionLiveScene";
import { artworkLightLayout, hasStackedArtworks, type ArtworkLightingMode } from "./artwork-light-layout";
import { isClickDelta } from "./viewer-input";
import { rankNearestLights } from "./light-pool";
import { LightPool, type PooledLight } from "./LightPool";

const UP = new Vector3(0, 1, 0);
/** Real GPU lights shared by the switched-on fixtures, and by the always-on sources. */
const LAMP_POOL_SIZE = 8;
const SOURCE_POOL_SIZE = 8;

type LightLayout = ReturnType<typeof artworkLightLayout> & { placementId: string };
/** Which fixtures visitors have switched on; read by the lamp pool, written by each lamp. */
interface LampSwitches { on: Set<string>; version: MutableRefObject<number> }

/** Each fixture has its own visitor-controlled switch, initially off. */
export function ArtworkGalleryLights({ artworks, elevation = 0, interactive = true, mode = "auto", modesByWallId }: { artworks: PlacedArtwork[]; elevation?: number; interactive?: boolean; mode?: ArtworkLightingMode | "auto"; modesByWallId?: Readonly<Record<string, ArtworkLightingMode>> }) {
  const layouts = useMemo(() => {
    const slots = artworks.flatMap(({ placement }) => { const slot = getGalleryArtworkSlot(placement.wallId); return slot ? [slot] : []; });
    return artworks.flatMap(({ placement, artwork }) => {
    const slot = getGalleryArtworkSlot(placement.wallId);
    const resolvedMode = modesByWallId?.[placement.wallId ?? ""] ?? (mode === "auto" ? slot && hasStackedArtworks(slot, slots) ? "source" : "fixture" : mode);
    return slot ? [{ ...artworkLightLayout({ ...slot, center: [placement.positionX, placement.positionY, placement.positionZ] }, elevation), mode: resolvedMode, artworkId: artwork.id, placementId: placement.id }] : [];
  }); }, [artworks, elevation, mode, modesByWallId]);
  const version = useRef(0);
  const switches = useMemo<LampSwitches>(() => ({ on: new Set(), version }), []);
  if (!layouts.length) return null;
  const fixtures = layouts.filter(layout => layout.mode === "fixture");
  return <group name="Artwork gallery lighting">
    {layouts.map(layout => layout.mode === "fixture" ? <ArtworkLamp key={layout.placementId} layout={layout} interactive={interactive} switches={switches} /> : null)}
    <ArtworkLightSources layouts={layouts.filter(layout => layout.mode === "source")} />
    <SwitchedLampPool layouts={fixtures} switches={switches} />
  </group>;
}

/** Fades a light out over its last 7.5 m of reach, so pool hand-overs never pop. */
function fadedSpots(layouts: LightLayout[], camera: Camera, direction: Vector3): PooledLight[] {
  return rankNearestLights(layouts, camera.position, direction).map(({ item, distanceSq }) => ({ ...item, intensity: item.intensity * Math.min(1, (225 - distanceSq) / 56) }));
}

/** Always enabled, without meshes or hit targets. Bound the GPU light count in dense rooms. */
function ArtworkLightSources({ layouts }: { layouts: LightLayout[] }) {
  if (!layouts.length) return null;
  return <LightPool name="Always-on artwork light sources" size={SOURCE_POOL_SIZE} penumbra={0.75} select={(camera, direction) => fadedSpots(layouts, camera, direction)} />;
}

/** The nearest switched-on fixtures get a real light; switching changes which, never how many. */
function SwitchedLampPool({ layouts, switches }: { layouts: LightLayout[]; switches: LampSwitches }) {
  return <LightPool name="Switched artwork lamps" size={Math.min(LAMP_POOL_SIZE, layouts.length)} penumbra={0.65} version={switches.version}
    select={(camera, direction) => fadedSpots(layouts.filter(layout => switches.on.has(layout.placementId)), camera, direction)} />;
}

function ArtworkLamp({ layout, interactive, switches }: { layout: LightLayout; interactive: boolean; switches: LampSwitches }) {
  const [on, setOn] = useState(false);
  const [hovered, setHovered] = useState(false);
  useCursor(interactive && hovered);
  function toggle(event: ThreeEvent<MouseEvent>) {
    event.stopPropagation();
    if (!interactive || !isClickDelta(event.delta)) return;
    const next = !on;
    setOn(next);
    if (next) switches.on.add(layout.placementId); else switches.on.delete(layout.placementId);
    switches.version.current += 1;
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
      </group>;
}
