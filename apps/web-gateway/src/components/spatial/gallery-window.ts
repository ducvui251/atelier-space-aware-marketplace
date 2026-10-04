import type { ExhibitionSceneWindowType, SceneWall } from "@atelier/contracts";

export interface GalleryWindow {
  id?: string;
  wallId: string;
  along: number;
  width: number;
  bottom: number;
  height: number;
}

export interface GalleryRectBounds {
  width: number;
  depth: number;
  centerX: number;
  centerZ: number;
}

export function galleryWindowForType(wall: SceneWall, type: ExhibitionSceneWindowType, along: number): GalleryWindow | null {
  const length = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
  if (length < 1.8 || wall.height < 2) return null;

  const width = Math.min(type === "center" ? 1.4 : type === "top" ? 2.2 : 4.6, length - 0.4);
  const height = Math.min(type === "center" ? 1.5 : type === "top" ? 0.85 : 1.7, wall.height - 0.4);
  if (width < 1 || height < 0.6) return null;
  const bottom = type === "top" ? wall.height - height - 0.2 : type === "center" ? (wall.height - height) / 2 : 0.55;

  return {
    wallId: wall.id,
    along: Math.min(Math.max(along, width / 2 + 0.2), length - width / 2 - 0.2),
    width,
    bottom,
    height,
  };
}

// ponytail: ceiling beams only follow axis-aligned loops; add clipping for irregular rooms if needed.
export function axisAlignedRectangle(points: readonly [number, number][]): GalleryRectBounds | null {
  if (points.length !== 4) return null;
  const xs = points.map(([x]) => x);
  const zs = points.map(([, z]) => z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const hasEveryCorner = points.every(([x, z]) =>
    (Math.abs(x - minX) < 0.01 || Math.abs(x - maxX) < 0.01) &&
    (Math.abs(z - minZ) < 0.01 || Math.abs(z - maxZ) < 0.01),
  );
  if (!hasEveryCorner || maxX - minX < 0.1 || maxZ - minZ < 0.1) return null;
  return { width: maxX - minX, depth: maxZ - minZ, centerX: (minX + maxX) / 2, centerZ: (minZ + maxZ) / 2 };
}
