import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gallerySlotPlacementError, type Artwork, type Exhibition } from "@atelier/contracts";
import { FITZ_MODEL_ARTWORKS, PREMADE_MODEL_ARTWORKS, linkPremadeModelArtworks, premadeExhibitionPreview } from "./premade-model-artworks";

const exhibition = { id: "exhibition", roomTemplateId: "gallery-3-fitz-favourites", scene: { builtinArtworks: true }, createdAt: "", updatedAt: "" } as Exhibition;
const catalog = FITZ_MODEL_ARTWORKS.map(([sourceKey], index) => ({ sourceKey, artwork: { id: `local-${index}`, verificationStatus: "verified" } as Artwork }));

describe("embedded Fitz artwork links", () => {
  it.each(Object.keys(PREMADE_MODEL_ARTWORKS))("keeps default %s empty unless original artworks are enabled", roomTemplateId => {
    const records = PREMADE_MODEL_ARTWORKS[roomTemplateId].map(([sourceKey], index) => ({ sourceKey, artwork: { id: `${roomTemplateId}-${index}`, verificationStatus: "verified" } as Artwork }));
    expect(linkPremadeModelArtworks({ ...exhibition, roomTemplateId }, [], records)).toHaveLength(records.length);
    expect(linkPremadeModelArtworks({ ...exhibition, roomTemplateId, scene: undefined }, [], records)).toEqual([]);
    expect(linkPremadeModelArtworks({ ...exhibition, roomTemplateId, scene: { ...exhibition.scene!, builtinArtworks: false } }, [], records)).toEqual([]);
  });
  it("keeps public exhibitions empty and excludes premade artwork from thumbnails", () => {
    const publicExhibition = { ...exhibition, type: "public" as const, artworkCount: 0 };
    expect(linkPremadeModelArtworks(publicExhibition, [], catalog)).toEqual([]);
    expect(premadeExhibitionPreview(publicExhibition, catalog, [])).toEqual(publicExhibition);
  });
  it.each([['the-picture-gallery', 'hallwyl', 110], ['sbhs-art-gallery', 'sbhs', 86]])("links all %s paintings by stable slot keys", (roomTemplateId, source, count) => {
    const gallery = { ...exhibition, roomTemplateId, artworkCount: 0 };
    const records = Array.from({ length: Number(count) }, (_, index) => ({ sourceKey: `${source}:slot-${index}`, artwork: { id: `remote-${index}`, verificationStatus: 'verified' } as Artwork }));
    const linked = linkPremadeModelArtworks(gallery, [], records);
    expect(linked).toHaveLength(Number(count));
    for (const work of linked) expect(gallerySlotPlacementError(roomTemplateId.toString(), work.placement)).toBeNull();
    expect(premadeExhibitionPreview(gallery, records, []).artworkCount).toBe(Number(count));
    const occupied = [{ wallId: linked[0].placement.wallId }];
    expect(linkPremadeModelArtworks(gallery, [], records, occupied)).toHaveLength(Number(count) - 1);
  });
  it("gives empty Fitz cards a catalog thumbnail and the viewer's artwork count", () => {
    const result = premadeExhibitionPreview({ ...exhibition, artworkCount: 0 }, catalog, []);
    expect(result.artworkCount).toBe(29);
    expect(result.previewArtworkId).toBe("local-0");
    const override = { ...exhibition, artworkCount: 1, previewArtworkId: "authored" };
    const saved = [{ wallId: `premade-${exhibition.roomTemplateId}-${FITZ_MODEL_ARTWORKS[0][1]}` }];
    expect(premadeExhibitionPreview(override, catalog, saved)).toMatchObject({ artworkCount: 29, previewArtworkId: "authored" });
    expect(premadeExhibitionPreview({ ...override, roomTemplateId: "white-cube" }, catalog, [])).toEqual({ ...override, roomTemplateId: "white-cube" });
  });
  it("covers the reviewed manifest exactly, with unique canonical slots", () => {
    const manifest = JSON.parse(readFileSync(new URL("../../../../../scripts/fitz-artworks.json", import.meta.url), "utf8"));
    expect(FITZ_MODEL_ARTWORKS.map(([key]) => key).sort()).toEqual(manifest.artworks.map((a: { sourceKey: string }) => a.sourceKey).sort());
    const linked = linkPremadeModelArtworks(exhibition, [], catalog);
    expect(linked).toHaveLength(29);
    expect(new Set(linked.map(work => work.placement.wallId)).size).toBe(29);
    for (const work of linked) {
      expect(work.embedded).toBe(true);
      expect(gallerySlotPlacementError(exhibition.roomTemplateId, work.placement)).toBeNull();
    }
  });
  it("resolves VPS IDs without changing saved placements or slot identities", () => {
    const local = linkPremadeModelArtworks(exhibition, [], catalog);
    const remote = linkPremadeModelArtworks(exhibition, [], catalog.map(entry => ({ ...entry, artwork: { ...entry.artwork, id: `vps-${entry.artwork.id}` } })));
    expect(remote.map(work => work.placement.wallId)).toEqual(local.map(work => work.placement.wallId));
    expect(remote[0].placement.artworkId).toBe("vps-local-0");
  });
  it("respects authored catalog and uploaded image overrides", () => {
    const linked = linkPremadeModelArtworks(exhibition, [], catalog);
    const placed = [{ ...linked[0], embedded: false }];
    const scene = { ...exhibition.scene, imagePlacements: [{ wallId: linked[1].placement.wallId }] } as Exhibition["scene"];
    const result = linkPremadeModelArtworks({ ...exhibition, scene }, placed, catalog);
    expect(result).toHaveLength(28);
    expect(result[0]).toBe(placed[0]);
    expect(result.filter(work => work.placement.wallId === linked[0].placement.wallId)).toHaveLength(1);
    expect(result.some(work => work.placement.wallId === linked[1].placement.wallId)).toBe(false);
  });
  it("omits missing and unverified records and leaves other rooms alone", () => {
    expect(linkPremadeModelArtworks(exhibition, [], [])).toEqual([]);
    expect(linkPremadeModelArtworks(exhibition, [], [{ ...catalog[0], artwork: { ...catalog[0].artwork, verificationStatus: "rejected" } }])).toEqual([]);
    expect(linkPremadeModelArtworks({ ...exhibition, roomTemplateId: "white-cube" }, [], catalog)).toEqual([]);
  });
  it("retains saved occupancy when an override's catalog read fails", () => {
    const wallId = `premade-${exhibition.roomTemplateId}-${FITZ_MODEL_ARTWORKS[0][1]}`;
    const linked = linkPremadeModelArtworks(exhibition, [], catalog, [{ wallId }]);
    expect(linked).toHaveLength(28);
    expect(linked.some(work => work.placement.wallId === wallId)).toBe(false);
  });
});
