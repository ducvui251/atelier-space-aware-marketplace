import { expect, it } from "vitest";
import { ExhibitionSceneDocumentSchema, GALLERY_ARTWORK_SLOTS, gallerySlotTransform } from "@atelier/contracts";
import { toSceneImagePlacement } from "./AddContentStep";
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
