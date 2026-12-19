"use client";

import { useMemo } from "react";
import { Object3D } from "three";
import { getGalleryArtworkSlot } from "@atelier/contracts";
import type { PlacedArtwork } from "./ExhibitionLiveScene";
import { artworkLightLayout } from "./artwork-light-layout";

/**
 * Every artwork on a premade slot gets an invisible, soft-edged downlight in front of and
 * above it, like a showroom. There are no lamp meshes, so the room model's own lamps are
 * the only fixtures a visitor sees.
 */
export function ArtworkGalleryLights({ artworks, elevation = 0, intensityScale = 1 }: { artworks: PlacedArtwork[]; elevation?: number; intensityScale?: number }) {
  const layouts = useMemo(() => artworks.flatMap(({ placement }) => {
    const slot = getGalleryArtworkSlot(placement.wallId);
    if (!slot) return [];
    const layout = artworkLightLayout({ ...slot, center: [placement.positionX, placement.positionY, placement.positionZ] }, elevation);
    const target = new Object3D();
    target.position.copy(layout.target);
    return [{ ...layout, target, placementId: placement.id }];
  }), [artworks, elevation]);
  if (!layouts.length) return null;
  return <group name="Artwork gallery lighting">
    {layouts.map(({ placementId, position, target, angle, distance, intensity }) => (
      <group key={placementId}>
        <primitive object={target} />
        <spotLight position={position} target={target} angle={angle} distance={distance} intensity={intensity * intensityScale} color="#ffe0ae" penumbra={0.9} decay={2} castShadow={false} />
      </group>
    ))}
  </group>;
}
