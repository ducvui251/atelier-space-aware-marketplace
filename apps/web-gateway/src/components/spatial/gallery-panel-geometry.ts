import { BufferGeometry, Float32BufferAttribute, PlaneGeometry } from "three";
import type { GalleryArtworkSlot } from "@atelier/contracts";

/** Canvas-local UVs keep artwork cropped to the original frame's actual outline. */
export function createGalleryPanelGeometry(width: number, height: number, outline?: GalleryArtworkSlot["outline"]) {
  if (!outline || outline.length < 3) return new PlaneGeometry(width, height);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(outline.flatMap(([x, y]) => [x * width, y * height, 0]), 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(outline.flatMap(([x, y]) => [x + 0.5, y + 0.5]), 2));
  geometry.setIndex(Array.from({ length: outline.length - 2 }, (_, index) => [0, index + 1, index + 2]).flat());
  geometry.computeVertexNormals();
  return geometry;
}
