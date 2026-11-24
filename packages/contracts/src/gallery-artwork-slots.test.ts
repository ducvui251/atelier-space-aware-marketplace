import { expect, it } from "vitest";
import { GALLERY_ARTWORK_SLOTS, gallerySlotPlacementError, gallerySlotTransform, getGalleryArtworkSlot } from "./gallery-artwork-slots";
import { CreateExhibitionPlacementRequestSchema } from "./v1";

it("snaps gallery artworks to their own unoccupied slot and rejects free placement", () => {
  expect(Object.keys(GALLERY_ARTWORK_SLOTS)).toHaveLength(11);
  for (const [templateId, slots] of Object.entries(GALLERY_ARTWORK_SLOTS)) {
    expect(slots.length).toBeGreaterThan(0);
    slots.forEach((slot, index) => {
      expect(slot.width).toBeGreaterThan(0);
      expect(slot.height).toBeGreaterThan(0);
      expect(Math.hypot(...slot.normal)).toBeCloseTo(1, 5);
      const wallId = `premade-${templateId}-${index}`;
      expect(getGalleryArtworkSlot(wallId)).toBe(slot);
      const placement = { id: "new", wallId, ...gallerySlotTransform(slot) };
      expect(gallerySlotPlacementError(templateId, placement, [placement])).toBeNull();
      expect(gallerySlotPlacementError(templateId, { ...placement, positionX: placement.positionX + 0.1 })).toBeTruthy();
      expect(gallerySlotPlacementError(templateId, { ...placement, positionY: NaN })).toBeTruthy();
      expect(gallerySlotPlacementError(templateId, { ...placement, rotationX: 20 })).toBeTruthy();
      expect(gallerySlotPlacementError(templateId, { ...placement, scale: 2 })).toBeTruthy();
      expect(gallerySlotPlacementError(templateId, placement, [{ id: "uploaded-other", wallId }])).toMatch(/occupied/);
      expect(gallerySlotPlacementError(templateId, { ...placement, wallId: "front" })).toBeTruthy();
      expect(CreateExhibitionPlacementRequestSchema.safeParse({ ...placement, artworkId: "00000000-0000-4000-8000-000000000001", requesterId: "00000000-0000-4000-8000-000000000002", requesterRole: "admin" }).success).toBe(true);
    });
  }
  expect(getGalleryArtworkSlot("premade-sbhs-art-gallery-01")).toBeUndefined();
  const first = { id: "same", wallId: "premade-sbhs-art-gallery-0", ...gallerySlotTransform(GALLERY_ARTWORK_SLOTS["sbhs-art-gallery"][0]) };
  expect(gallerySlotPlacementError("sbhs-art-gallery", first, [first, first])).toMatch(/occupied/);
  expect(gallerySlotPlacementError("sbhs-art-gallery", { ...first, widthMeters: 99 })).toBeTruthy();
  expect(getGalleryArtworkSlot("premade-sbhs-art-gallery-1e1")).toBeUndefined();
  expect(gallerySlotPlacementError("art-gallery", { positionX: 1, positionY: 2, positionZ: 3, rotationY: 0 })).toBeNull();
  expect(gallerySlotPlacementError("vr-gallery-house-baked", { wallId: "premade-sbhs-art-gallery-0", ...gallerySlotTransform(GALLERY_ARTWORK_SLOTS["sbhs-art-gallery"][0]) })).toBeTruthy();
});

it("keeps Picture Gallery targets separate and on their scanned painting surfaces", () => {
  const slots = GALLERY_ARTWORK_SLOTS["the-picture-gallery"];
  expect(slots).toHaveLength(110);
  // Surface envelopes measured from the normalized, Draco-decoded runtime GLB.
  for (const [index, axis, min, max] of [
    [0, 0, -2.80041, -2.77506],
    [73, 2, -7.45602, -7.40334],
    [99, 2, 7.09922, 7.15856],
    [104, 2, 7.17339, 7.2104],
  ]) {
    const slot = slots[index];
    const position = gallerySlotTransform(slot);
    const depth = axis === 0 ? position.positionX : position.positionZ;
    const normal = slot.normal[axis === 0 ? 0 : 1];
    expect((depth - min) * normal).toBeGreaterThan(0);
    expect((depth - max) * normal).toBeGreaterThan(0);
    expect(Math.max(Math.abs(depth - min), Math.abs(depth - max))).toBeLessThan(0.1);
  }
  slots.forEach((a, index) => slots.slice(index + 1).forEach((b) => {
    if (a.normal[0] !== b.normal[0] || a.normal[1] !== b.normal[1]) return;
    const axis = a.normal[0] ? 2 : 0;
    const overlapWidth = (a.width + b.width) / 2 - Math.abs(a.center[axis] - b.center[axis]);
    const overlapHeight = (a.height + b.height) / 2 - Math.abs(a.center[1] - b.center[1]);
    expect(overlapWidth > 0.001 && overlapHeight > 0.001, `slots ${index} and ${slots.indexOf(b)} overlap`).toBe(false);
  }));
  expect(slots[88].height).toBeGreaterThan(0.3);
});
