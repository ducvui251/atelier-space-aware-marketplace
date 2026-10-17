import type { ExhibitionSceneDocument } from "./index.ts";

export interface ContributionWallPlacement { wallId: string; along: number; height: number; side: "front" | "back" }

export function resolveContributionWallPlacement(scene: ExhibitionSceneDocument, input: ContributionWallPlacement, artwork: { widthCm: number; heightCm: number }) {
  const wall = scene.walls.find(wall => wall.id === input.wallId);
  if (!wall || !Number.isFinite(input.along) || !Number.isFinite(input.height)) throw new Error("Choose a gallery wall");
  const dx = wall.end[0] - wall.start[0], dz = wall.end[1] - wall.start[1], length = Math.hypot(dx, dz);
  const scale = Math.min(1, 120 / artwork.widthCm, 120 / artwork.heightCm);
  const width = artwork.widthCm / 100 * scale, height = artwork.heightCm / 100 * scale;
  if (!Number.isFinite(scale) || width <= 0 || height <= 0 || length === 0) throw new Error("Invalid artwork dimensions");
  if (input.along < width / 2 + .1 || input.along > length - width / 2 - .1 || input.height < height / 2 + .1 || input.height > wall.height - height / 2 - .1) throw new Error("Keep the artwork inside the wall boundaries");
  if ([...(scene.doors ?? []), ...(scene.windows ?? [])].some(opening => opening.wallId === wall.id && Math.abs(opening.along - input.along) < width / 2 + 1)) throw new Error("Keep artworks clear of doors and windows");
  const side = input.side === "back" ? -1 : 1;
  const normal: [number, number] = [-dz / length * side, dx / length * side];
  return { id: `custom-${encodeURIComponent(wall.id)}-${input.side}-free-${Math.round(input.along * 100)}-${Math.round(input.height * 100)}`, wallId: wall.id, width, height,
    positionX: wall.start[0] + dx * input.along / length + normal[0] * (wall.thickness / 2 + .02), positionY: input.height,
    positionZ: wall.start[1] + dz * input.along / length + normal[1] * (wall.thickness / 2 + .02), rotationX: 0,
    rotationY: Math.atan2(normal[0], normal[1]) * 180 / Math.PI, rotationZ: 0, scale };
}
