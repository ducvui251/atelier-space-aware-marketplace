"use client";

import { useEffect, useMemo } from "react";
import type { GalleryArtworkSlot } from "@atelier/contracts";
import { createGalleryPanelGeometry } from "./gallery-panel-geometry";

export function GalleryPanelGeometry({ width, height, outline }: { width: number; height: number; outline?: GalleryArtworkSlot["outline"] }) {
  const geometry = useMemo(() => createGalleryPanelGeometry(width, height, outline), [width, height, outline]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}
