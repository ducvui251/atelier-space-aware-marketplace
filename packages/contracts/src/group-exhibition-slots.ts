import type { ExhibitionSceneDocument } from "./index.ts";
import { GALLERY_ARTWORK_SLOTS, type GalleryArtworkSlot } from "./gallery-artwork-slots.ts";

export type GroupExhibitionSlot = GalleryArtworkSlot & { id: string; wallId?: string; levelId?: string };

/** Stable contribution positions derived from the saved gallery, shared by UI and server. */
export function getGroupExhibitionSlots(templateId: string, scene?: ExhibitionSceneDocument | null): GroupExhibitionSlot[] {
  const premade = GALLERY_ARTWORK_SLOTS[templateId];
  if (premade) return premade.map((slot, index) => ({ ...slot, id: `premade-${templateId}-${index}` }));
  return (scene?.walls ?? []).flatMap(wall => {
    const dx = wall.end[0] - wall.start[0], dz = wall.end[1] - wall.start[1];
    const length = Math.hypot(dx, dz);
    if (length < 1.6 || wall.height < 2.2) return [];
    const count = Math.floor(length / 2);
    const openings = [...(scene?.doors ?? []), ...(scene?.windows ?? [])].filter(opening => opening.wallId === wall.id);
    return Array.from({ length: count }, (_, index) => {
      const along = length * (index + 0.5) / count;
      if (openings.some(opening => Math.abs(opening.along - along) < 1.8)) return [];
      return [1, -1].map(side => {
        const normal: [number, number] = [-dz / length * side, dx / length * side];
        const offset = wall.thickness / 2;
        return { id: `custom-${encodeURIComponent(wall.id)}-${side === 1 ? "front" : "back"}-${index}`, wallId: wall.id, levelId: wall.levelId,
          center: [wall.start[0] + dx * along / length + normal[0] * offset, 1.5, wall.start[1] + dz * along / length + normal[1] * offset] as [number, number, number], width: 1.2, height: 1.2, normal };
      });
    }).flat();
  });
}

export function groupSlotWallId(slotId?: string | null) {
  const match = slotId?.match(/^custom-(.+)-(front|back)-(?:free-)?\d+(?:-\d+)?$/);
  return match ? decodeURIComponent(match[1]) : slotId;
}
