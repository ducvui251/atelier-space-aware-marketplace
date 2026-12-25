"use client";

import { useMemo } from "react";
import { Object3D, Vector3, type Camera } from "three";
import { getGalleryArtworkSlot } from "@atelier/contracts";
import type { PlacedArtwork } from "./ExhibitionLiveScene";
import { artworkLightLayout } from "./artwork-light-layout";
import { rankNearestLights } from "./light-pool";
import { LightPool, type PooledLight } from "./LightPool";

/** Real GPU spot lights shared by every artwork's downlight; the nearest ones are lit. */
const SOURCE_POOL_SIZE = 8;

type LightLayout = ReturnType<typeof artworkLightLayout> & { placementId: string };

/**
 * Small galleries light every occupied slot. Busy galleries share a fixed number of
 * downlights so adding artworks does not keep increasing the renderer's light count.
 */
export function ArtworkGalleryLights({ artworks, elevation = 0, intensityScale = 1, maxActiveLights = SOURCE_POOL_SIZE }: { artworks: PlacedArtwork[]; elevation?: number; intensityScale?: number; maxActiveLights?: number }) {
  const layouts = useMemo<LightLayout[]>(() => artworks.flatMap(({ placement }) => {
    const slot = getGalleryArtworkSlot(placement.wallId);
    return slot ? [{ ...artworkLightLayout({ ...slot, center: [placement.positionX, placement.positionY, placement.positionZ] }, elevation), placementId: placement.id }] : [];
  }), [artworks, elevation]);
  if (!layouts.length) return null;
  if (layouts.length <= maxActiveLights) {
    return <group name="Artwork gallery lighting">
      {layouts.map((layout) => <ArtworkDownlight key={layout.placementId} layout={layout} intensityScale={intensityScale} />)}
    </group>;
  }
  return <group name="Artwork gallery lighting">
    <LightPool name="Artwork downlights" penumbra={0.9} size={maxActiveLights} select={(camera, direction) => fadedLights(layouts, camera, direction, intensityScale, maxActiveLights)} />
  </group>;
}

function ArtworkDownlight({ layout, intensityScale }: { layout: LightLayout; intensityScale: number }) {
  const target = useMemo(() => {
    const object = new Object3D();
    object.position.copy(layout.target);
    return object;
  }, [layout.target]);
  return <group>
    <primitive object={target} />
    <spotLight position={layout.position} target={target} angle={layout.angle} distance={layout.distance} intensity={layout.intensity * intensityScale} color="#ffe0ae" penumbra={0.9} decay={2} castShadow={false} />
  </group>;
}

/** Softens the cutoff near the pool's maximum camera distance. */
export function fadedLights(layouts: LightLayout[], camera: Camera, direction: Vector3, intensityScale = 1, limit = SOURCE_POOL_SIZE): PooledLight[] {
  return rankNearestLights(layouts, camera.position, direction, { limit }).map(({ item, distanceSq }) => ({ ...item, intensity: item.intensity * intensityScale * Math.min(1, (225 - distanceSq) / 56) }));
}
