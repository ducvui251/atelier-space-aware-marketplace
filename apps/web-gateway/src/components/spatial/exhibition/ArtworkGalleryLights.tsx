"use client";

import { useMemo } from "react";
import { Vector3, type Camera } from "three";
import { getGalleryArtworkSlot } from "@atelier/contracts";
import type { PlacedArtwork } from "./ExhibitionLiveScene";
import { artworkLightLayout } from "./artwork-light-layout";
import { rankNearestLights } from "./light-pool";
import { LightPool, type PooledLight } from "./LightPool";

/** Real GPU point lights shared by every artwork's light; the nearest ones are lit. */
const SOURCE_POOL_SIZE = 8;

type LightLayout = ReturnType<typeof artworkLightLayout> & { placementId: string };

/**
 * Every artwork on a premade slot gets an invisible, always-on point light in front of and
 * above it. There are no lamp meshes and nothing to switch, so the room model's own lamps
 * are the only fixtures a visitor sees.
 */
export function ArtworkGalleryLights({ artworks, elevation = 0 }: { artworks: PlacedArtwork[]; elevation?: number }) {
  const layouts = useMemo<LightLayout[]>(() => artworks.flatMap(({ placement }) => {
    const slot = getGalleryArtworkSlot(placement.wallId);
    return slot ? [{ ...artworkLightLayout({ ...slot, center: [placement.positionX, placement.positionY, placement.positionZ] }, elevation), placementId: placement.id }] : [];
  }), [artworks, elevation]);
  if (!layouts.length) return null;
  return <group name="Artwork gallery lighting">
    <LightPool name="Always-on artwork point lights" kind="point" size={Math.min(SOURCE_POOL_SIZE, layouts.length)} select={(camera, direction) => fadedLights(layouts, camera, direction)} />
  </group>;
}

/** Fades a light out over its last 7.5 m of reach, so pool hand-overs never pop. */
export function fadedLights(layouts: LightLayout[], camera: Camera, direction: Vector3): PooledLight[] {
  return rankNearestLights(layouts, camera.position, direction, { limit: SOURCE_POOL_SIZE }).map(({ item, distanceSq }) => ({ ...item, intensity: item.intensity * Math.min(1, (225 - distanceSq) / 56) }));
}
