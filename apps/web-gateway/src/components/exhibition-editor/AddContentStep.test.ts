import { expect, it } from "vitest";
import { ExhibitionSceneDocumentSchema, GALLERY_ARTWORK_SLOTS, gallerySlotPlacementError, gallerySlotTransform } from "@atelier/contracts";
import { artworkPlacementRequest, toSceneImagePlacement } from "./AddContentStep";

it("places a published artwork on every premade slot, including slots rotated about X/Z", () => {
  for (const [templateId, slots] of Object.entries(GALLERY_ARTWORK_SLOTS)) {
    slots.forEach((slot, index) => {
      const wallId = `premade-${templateId}-${index}`;
      const request = artworkPlacementRequest("artwork-1", { wallId, ...gallerySlotTransform(slot) }, 0);
      expect(gallerySlotPlacementError(templateId, request), wallId).toBeNull();
    });
  }
  const rotated = GALLERY_ARTWORK_SLOTS["vr-gallery-japanese-garden"].findIndex((slot) => slot.rotation?.[0] === -180);
  expect(rotated).toBeGreaterThanOrEqual(0);
});

it("keeps free-wall placements upright", () => {
  const request = artworkPlacementRequest("artwork-1", { wallId: "wall-1", positionX: 1, positionY: 1.5, positionZ: 2, rotationY: 90 }, 3);
  expect(request).toMatchObject({ rotationX: 0, rotationZ: 0, scale: 1, order: 3 });
});
import { createDefaultScene } from "./editor-state";

it("saves device uploads without leaking published-artwork scale into the scene", () => {
  for (const [templateId, slots] of Object.entries(GALLERY_ARTWORK_SLOTS)) {
    const slot = slots[0];
    const placement = {
      id: "uploaded-test",
      image: { id: "image-test", name: "Device image", imageUrl: "/image.png", widthMeters: slot.width, heightMeters: slot.height },
      wallId: `premade-${templateId}-0`,
      transform: { ...gallerySlotTransform(slot), wallId: "must-not-override-the-slot" },
    };
    const saved = toSceneImagePlacement(placement);
    expect(saved).not.toHaveProperty("scale");
    expect(saved.wallId).toBe(placement.wallId);
    expect(saved.positionX).toBe(placement.transform.positionX);
    expect(saved.widthMeters).toBe(slot.width);
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...createDefaultScene(), imagePlacements: [saved] }).success, templateId).toBe(true);
  }
});
