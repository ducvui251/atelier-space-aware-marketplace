import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Euler, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Texture, Vector3 } from "three";
import { CreateExhibitionRequestSchema, CreateExhibitionPlacementRequestSchema, ExhibitionSceneDocumentSchema, GALLERY_ARTWORK_SLOTS, NEW_PREMADE_GALLERY_MODELS, gallerySlotPlacementError, gallerySlotTransform, getGroupExhibitionSlots, getViewerSpawnError } from "@atelier/contracts";
import { EXHIBITION_ROOM_OPTIONS, getExhibitionRoomOption, getExhibitionViewerSpawn } from "./exhibition-room-options";
import { createSceneFromExhibition, initialEditorCameraPose } from "../exhibition-editor/editor-state";
import { createGalleryPanelGeometry } from "../spatial/gallery-panel-geometry";
import { preserveBakedModelMaterials } from "../spatial/premade-baked-materials";

describe("new premade gallery integration", () => {
  for (const model of NEW_PREMADE_GALLERY_MODELS) {
    it(`creates, saves and places artwork in ${model.name}`, () => {
      const option = getExhibitionRoomOption(model.id)!;
      expect(EXHIBITION_ROOM_OPTIONS.includes(option)).toBe(!["abandoned-vr-gallery", "vr-gallery-04-underground"].includes(model.id));
      expect(existsSync(resolve("public/pre-made-models", option.thumbnailFile!))).toBe(true);
      const bytes = readFileSync(resolve("public/pre-made-models", option.modelFile!));
      expect(bytes.toString("ascii", 0, 4)).toBe("glTF");
      expect(bytes.readUInt32LE(8)).toBe(bytes.length);
      const doc = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
      expect(doc.extensionsRequired).toEqual(expect.arrayContaining(["KHR_draco_mesh_compression", "KHR_texture_basisu"]));
      expect(doc.images.every((image: { mimeType: string }) => image.mimeType === "image/ktx2")).toBe(true);
      const scene = createSceneFromExhibition({ roomWidth: model.dimensionsMeters[0], roomDepth: model.dimensionsMeters[2], wallSegments: [] });
      scene.viewerSpawn = getExhibitionViewerSpawn(scene, model.id);
      expect(getViewerSpawnError(scene)).toBeNull();
      expect(scene.viewerSpawn?.cameraYaw).toBe(model.viewerSpawnYaw);
      expect(initialEditorCameraPose(scene, model.id)?.position.slice(0, 1)).toEqual([model.viewerSpawnPosition[0]]);
      const saved = CreateExhibitionRequestSchema.parse({ creatorType: "admin", creatorId: "00000000-0000-4000-8000-000000000001", title: model.name, slug: model.id, roomTemplateId: model.id, scene });
      expect(ExhibitionSceneDocumentSchema.parse(JSON.parse(JSON.stringify(saved.scene)))).toEqual(scene);
      expect(getGroupExhibitionSlots(model.id)).toHaveLength(GALLERY_ARTWORK_SLOTS[model.id].length);
      for (const [index, slot] of GALLERY_ARTWORK_SLOTS[model.id].entries()) {
        const placement = { wallId: `premade-${model.id}-${index}`, ...gallerySlotTransform(slot), widthMeters: slot.width, heightMeters: slot.height };
        expect(gallerySlotPlacementError(model.id, placement)).toBeNull();
        expect(CreateExhibitionPlacementRequestSchema.safeParse({ ...placement, artworkId: "00000000-0000-4000-8000-000000000002", requesterId: "00000000-0000-4000-8000-000000000001", requesterRole: "admin" }).success).toBe(true);
        // Draco quantization can move a boundary plane by a few micrometres.
        expect(Math.abs(slot.center[0])).toBeLessThanOrEqual(model.dimensionsMeters[0] / 2 + 0.001);
        expect(Math.abs(slot.center[2])).toBeLessThanOrEqual(model.dimensionsMeters[2] / 2 + 0.001);
        if (!slot.outline) continue;
        const rotation = slot.rotation!.map(value => value * Math.PI / 180) as [number, number, number];
        const normal = new Vector3(0, 0, 1).applyEuler(new Euler(...rotation));
        expect(Math.hypot(normal.x, normal.z)).toBeGreaterThan(0.8);
        expect(normal.x * slot.normal[0] + normal.z * slot.normal[1]).toBeGreaterThan(0.8);
        const geometry = createGalleryPanelGeometry(slot.width, slot.height, slot.outline);
        expect(geometry.getAttribute("position").count).toBe(slot.outline.length);
        const uv = geometry.getAttribute("uv");
        for (let vertex = 0; vertex < uv.count; vertex++) {
          expect(uv.getX(vertex)).toBeGreaterThanOrEqual(0);
          expect(uv.getX(vertex)).toBeLessThanOrEqual(1);
          expect(uv.getY(vertex)).toBeGreaterThanOrEqual(0);
          expect(uv.getY(vertex)).toBeLessThanOrEqual(1);
        }
        geometry.dispose();
      }
    });
  }
  it("keeps Hallwyl's floor plan out of the walkable rooms and retains shaped portrait targets", () => {
    const option = getExhibitionRoomOption("hallwyl-museum-first-floor")!;
    expect(option.modelOrigin?.[1]).toBe(4.5);
    expect(option.hiddenModelNodes).toContain("Floor_Plan_0");
    expect(GALLERY_ARTWORK_SLOTS[option.id].some(slot => (slot.outline?.length ?? 0) > 8)).toBe(true);
    expect(GALLERY_ARTWORK_SLOTS["the-morning-room"].some(slot => slot.outline?.length === 8)).toBe(true);
  });
  it("preserves Underground's baked lighting without changing cached materials or furniture", () => {
    const original = new MeshStandardMaterial({ name: "Паркет - 02", map: new Texture(), metalness: 1 });
    const furniture = new MeshStandardMaterial({ name: "bench", metalness: 0.5 });
    const cached = new Group();
    cached.add(new Mesh(undefined, original), new Mesh(undefined, furniture));
    const copy = cached.clone(true);
    const dispose = preserveBakedModelMaterials(copy, getExhibitionRoomOption("vr-gallery-04-underground")!.unlitModelMaterials);
    const replacement = (copy.children[0] as Mesh).material as MeshBasicMaterial;
    expect(replacement).toBeInstanceOf(MeshBasicMaterial);
    expect(replacement.map).toBe(original.map);
    expect((cached.children[0] as Mesh).material).toBe(original);
    expect(original.metalness).toBe(1);
    expect((copy.children[1] as Mesh).material).toBe(furniture);
    dispose();
  });
});
