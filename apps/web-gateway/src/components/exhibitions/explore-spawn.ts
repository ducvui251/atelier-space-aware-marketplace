import type { ExhibitionPlacement, ExhibitionSceneDocument, ExhibitionViewerSpawn } from "@atelier/contracts";
import type { PlacedArtwork } from "@/components/spatial/exhibition/ExhibitionLiveScene";

/** Stand `distance` m in front of a placement (its facing normal is (sin ry, cos ry)), looking at it. */
export function spawnFacingPlacement(
  placement: ExhibitionPlacement,
  scene: ExhibitionSceneDocument | undefined,
  fallbackLevelId: string | undefined,
  distance = 2
): ExhibitionViewerSpawn {
  const yaw = (placement.rotationY * Math.PI) / 180;
  const wall = placement.wallId ? scene?.walls.find((candidate) => candidate.id === placement.wallId) : undefined;
  return {
    levelId: wall?.levelId ?? fallbackLevelId ?? "",
    position: [placement.positionX + distance * Math.sin(yaw), placement.positionZ + distance * Math.cos(yaw)],
    cameraHeight: 1.6,
    cameraYaw: yaw
  };
}

/** Open straight in the viewer: a resolved Explore-more deep link (?artwork=) or the stage door (?enter=1). */
export const shouldAutoEnter = (focusSpawn: ExhibitionViewerSpawn | undefined, enter: string | string[] | undefined) =>
  Boolean(focusSpawn) || enter === "1";

export function resolveFocusSpawn(
  placed: PlacedArtwork[],
  artworkId: string | undefined,
  scene: ExhibitionSceneDocument | undefined,
  fallbackLevelId: string | undefined
): ExhibitionViewerSpawn | undefined {
  const match = artworkId ? placed.find(({ artwork }) => artwork.id === artworkId) : undefined;
  return match && spawnFacingPlacement(match.placement, scene, fallbackLevelId);
}
