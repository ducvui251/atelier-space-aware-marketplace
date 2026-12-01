"use client";

import { useMemo } from "react";
import { Box3, Vector3 } from "three";
import type { DecorItem } from "../exhibitions/exhibition-room-options";
import { useGalleryModel } from "./use-gallery-model";

/** A prop model centred on its footprint, standing on the parent's floor. Suspends while loading. */
export function DecorModel({ file, position, scale, rotationY = 0 }: DecorItem) {
  const { scene } = useGalleryModel(`/pre-made-models/decor/${file}`);
  const model = useMemo(() => {
    const copy = scene.clone(true);
    copy.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(copy);
    const center = bounds.getCenter(new Vector3());
    copy.position.set(-center.x, -bounds.min.y, -center.z);
    return copy;
  }, [scene]);

  return <group position={[position[0], 0, position[1]]} rotation-y={rotationY} scale={scale}><primitive object={model} dispose={null} /></group>;
}
