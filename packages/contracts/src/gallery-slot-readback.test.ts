import { expect, it, vi } from "vitest";
import { ExhibitionSceneDocumentSchema, GALLERY_ARTWORK_SLOTS, gallerySlotPlacementError, gallerySlotTransform } from "./index";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../../persistence/src/index", () => ({ query }));
vi.mock("../../config/src/service-client", () => ({ requestInternalService: vi.fn() }));
import { findExhibitionById, listExhibitionPlacements } from "../../../services/room-preview-service/src/infrastructure/exhibition-repository";

it("reads saved fixed-slot artworks at corrected coordinates while retaining identity", async () => {
  query.mockResolvedValueOnce([
    { id: "saved", artwork_id: "art", wall_id: "premade-the-picture-gallery-73", position_z: "-6.15636" },
    { id: "free", wall_id: "custom-wall", position_x: "2", position_y: "1", position_z: "3", rotation_x: "0", rotation_y: "0", rotation_z: "0", scale: "1" },
  ]);
  const [fixed, free] = await listExhibitionPlacements("exhibition");
  expect(fixed).toMatchObject({ id: "saved", artworkId: "art", ...gallerySlotTransform(GALLERY_ARTWORK_SLOTS["the-picture-gallery"][73]) });
  expect(free).toMatchObject({ positionX: 2, positionY: 1, positionZ: 3 });
});

it("reads saved device uploads at corrected slot dimensions without adding scale", async () => {
  const image = { id: "uploaded", name: "Device image", wallId: "premade-the-picture-gallery-88", imageUrl: "/image.png", widthMeters: 0.415, heightMeters: 0.14, positionX: -1.6525, positionY: 0.72408, positionZ: -7.36294, rotationY: 0 };
  const scene = { version: 1, activeLevelId: "ground", levels: [{ id: "ground", name: "Ground", elevation: 0, floor: { width: 20, depth: 20 } }], walls: [], imagePlacements: [image] };
  query.mockResolvedValueOnce([{ id: "exhibition", scene_document: JSON.stringify(scene) }]);
  const result = await findExhibitionById("exhibition");
  const saved = result?.scene?.imagePlacements?.[0];
  expect(saved).toMatchObject({ id: "uploaded", widthMeters: 0.36, heightMeters: 0.38, positionY: 0.86408 });
  expect(saved).not.toHaveProperty("scale");
  expect(ExhibitionSceneDocumentSchema.safeParse(result?.scene).success).toBe(true);
});

it("a saved placement follows its slot and stays valid", async () => {
  query.mockResolvedValueOnce([
    { id: "morning", artwork_id: "art", wall_id: "premade-the-morning-room-0", position_x: "9", position_y: "9", position_z: "9", rotation_x: "5", rotation_y: "5", rotation_z: "5", scale: "2", placement_order: null },
  ]);
  const [mapped] = await listExhibitionPlacements("exhibition");
  expect(mapped).toMatchObject({ id: "morning", wallId: "premade-the-morning-room-0", ...gallerySlotTransform(GALLERY_ARTWORK_SLOTS["the-morning-room"][0]) });
  expect(gallerySlotPlacementError("the-morning-room", mapped, [mapped])).toBeNull();
});
