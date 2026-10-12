import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gallerySlotPlacementError, type Artwork, type Exhibition } from "@atelier/contracts";
import { FITZ_MODEL_ARTWORKS, linkFitzModelArtworks, fitzExhibitionPreview } from "./fitz-model-artworks";

const exhibition = { id: "exhibition", roomTemplateId: "gallery-3-fitz-favourites", createdAt: "", updatedAt: "" } as Exhibition;
const catalog = FITZ_MODEL_ARTWORKS.map(([sourceKey], index) => ({ sourceKey, artwork: { id: `local-${index}`, verificationStatus: "verified" } as Artwork }));

describe("embedded Fitz artwork links", () => {
  it("gives empty Fitz cards a catalog thumbnail and the viewer's artwork count", () => {
    const result = fitzExhibitionPreview({ ...exhibition, artworkCount: 0 }, catalog, []);
    expect(result.artworkCount).toBe(29);
    expect(result.previewArtworkId).toBe("local-0");
    const override = { ...exhibition, artworkCount: 1, previewArtworkId: "authored" };
    const saved = [{ wallId: `premade-${exhibition.roomTemplateId}-${FITZ_MODEL_ARTWORKS[0][1]}` }];
    expect(fitzExhibitionPreview(override, catalog, saved)).toMatchObject({ artworkCount: 29, previewArtworkId: "authored" });
    expect(fitzExhibitionPreview({ ...override, roomTemplateId: "white-cube" }, catalog, [])).toEqual({ ...override, roomTemplateId: "white-cube" });
  });
  it("covers the reviewed manifest exactly, with unique canonical slots", () => {
    const manifest = JSON.parse(readFileSync(new URL("../../../../../scripts/fitz-artworks.json", import.meta.url), "utf8"));
    expect(FITZ_MODEL_ARTWORKS.map(([key]) => key).sort()).toEqual(manifest.artworks.map((a: { sourceKey: string }) => a.sourceKey).sort());
    const linked = linkFitzModelArtworks(exhibition, [], catalog);
    expect(linked).toHaveLength(29);
    expect(new Set(linked.map(work => work.placement.wallId)).size).toBe(29);
    for (const work of linked) {
      expect(work.embedded).toBe(true);
      expect(gallerySlotPlacementError(exhibition.roomTemplateId, work.placement)).toBeNull();
    }
  });
  it("resolves VPS IDs without changing saved placements or slot identities", () => {
    const local = linkFitzModelArtworks(exhibition, [], catalog);
    const remote = linkFitzModelArtworks(exhibition, [], catalog.map(entry => ({ ...entry, artwork: { ...entry.artwork, id: `vps-${entry.artwork.id}` } })));
    expect(remote.map(work => work.placement.wallId)).toEqual(local.map(work => work.placement.wallId));
    expect(remote[0].placement.artworkId).toBe("vps-local-0");
  });
  it("respects authored catalog and uploaded image overrides", () => {
    const linked = linkFitzModelArtworks(exhibition, [], catalog);
    const placed = [{ ...linked[0], embedded: false }];
    const scene = { imagePlacements: [{ wallId: linked[1].placement.wallId }] } as Exhibition["scene"];
    const result = linkFitzModelArtworks({ ...exhibition, scene }, placed, catalog);
    expect(result).toHaveLength(28);
    expect(result[0]).toBe(placed[0]);
    expect(result.filter(work => work.placement.wallId === linked[0].placement.wallId)).toHaveLength(1);
    expect(result.some(work => work.placement.wallId === linked[1].placement.wallId)).toBe(false);
  });
  it("omits missing and unverified records and leaves other rooms alone", () => {
    expect(linkFitzModelArtworks(exhibition, [], [])).toEqual([]);
    expect(linkFitzModelArtworks(exhibition, [], [{ ...catalog[0], artwork: { ...catalog[0].artwork, verificationStatus: "rejected" } }])).toEqual([]);
    expect(linkFitzModelArtworks({ ...exhibition, roomTemplateId: "white-cube" }, [], catalog)).toEqual([]);
  });
  it("retains saved occupancy when an override's catalog read fails", () => {
    const wallId = `premade-${exhibition.roomTemplateId}-${FITZ_MODEL_ARTWORKS[0][1]}`;
    const linked = linkFitzModelArtworks(exhibition, [], catalog, [{ wallId }]);
    expect(linked).toHaveLength(28);
    expect(linked.some(work => work.placement.wallId === wallId)).toBe(false);
  });
});
