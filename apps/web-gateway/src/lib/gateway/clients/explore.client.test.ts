import { beforeEach, expect, it, vi } from "vitest";
import type { Artwork, Exhibition } from "@atelier/contracts";
import { PREMADE_MODEL_ARTWORKS } from "@/components/exhibitions/premade-model-artworks";
import { getExhibitionRoomOption } from "@/components/exhibitions/exhibition-room-options";

vi.mock("../http-client", () => ({ requestService: vi.fn() }));
vi.mock("./artwork.client", () => ({ listPremadeArtworks: vi.fn() }));
import { requestService } from "../http-client";
import { listPremadeArtworks } from "./artwork.client";
import { getExploreStatus } from "./explore.client";

const templates = Object.keys(PREMADE_MODEL_ARTWORKS);
const catalog = templates.flatMap(template => PREMADE_MODEL_ARTWORKS[template].map(([sourceKey]) => ({
  sourceKey, artwork: { id: sourceKey, verificationStatus: "verified" } as Artwork,
})));
const galleries = templates.map(template => ({ id: template, slug: template, title: template, roomTemplateId: template,
  type: "individual", status: "published", updatedAt: "2026-01-01", scene: { builtinArtworks: true },
} as Exhibition));
let occupied: { wallId: string }[];
let saved: { artworkId: string; exhibition: { slug: string; title: string } | null }[];

beforeEach(() => {
  vi.clearAllMocks();
  occupied = [];
  saved = [];
  vi.mocked(listPremadeArtworks).mockResolvedValue(catalog);
  vi.mocked(requestService).mockImplementation(async (_service, path) => {
    if (path.startsWith("/v1/room-preview/explore?")) return { items: saved };
    if (path.endsWith("/placements")) return { items: occupied };
    return { items: galleries };
  });
});

it("links all 225 built-in artworks across the three published galleries", async () => {
  const items = await getExploreStatus(catalog.map(entry => entry.artwork.id));
  expect(items).toHaveLength(225);
  for (const gallery of galleries) {
    for (const [sourceKey] of PREMADE_MODEL_ARTWORKS[gallery.roomTemplateId]) {
      expect(items.find(item => item.artworkId === sourceKey)?.exhibition?.slug).toBe(gallery.slug);
    }
  }
});

it("excludes slots replaced by saved artworks or scene images", async () => {
  occupied = galleries.map(gallery => ({ wallId: `premade-${gallery.roomTemplateId}-${PREMADE_MODEL_ARTWORKS[gallery.roomTemplateId][0][1]}` }));
  const withImages = galleries.map(gallery => ({ ...gallery, scene: { ...gallery.scene, imagePlacements: [{ wallId: `premade-${gallery.roomTemplateId}-${PREMADE_MODEL_ARTWORKS[gallery.roomTemplateId][1][1]}` }] } }));
  vi.mocked(requestService).mockImplementation(async (_service, path) => ({ items: path.includes("explore?") ? [] : path.endsWith("/placements") ? occupied : withImages }));
  const items = await getExploreStatus(catalog.map(entry => entry.artwork.id));
  expect(items.filter(item => !item.exhibition)).toHaveLength(6);
});

it("excludes public rooms, drafts, and unverified artworks", async () => {
  vi.mocked(listPremadeArtworks).mockResolvedValue(catalog.map(entry => ({ ...entry, artwork: { ...entry.artwork, verificationStatus: "rejected" } })));
  expect((await getExploreStatus(catalog.map(entry => entry.artwork.id))).every(item => !item.exhibition)).toBe(true);
  vi.mocked(listPremadeArtworks).mockResolvedValue(catalog);
  vi.mocked(requestService).mockImplementation(async (_service, path) => ({ items: path.includes("explore?") ? [] : galleries.flatMap(gallery => [{ ...gallery, type: "public" }, { ...gallery, status: "draft" }]) }));
  expect((await getExploreStatus(catalog.map(entry => entry.artwork.id))).every(item => !item.exhibition)).toBe(true);
});

it("preserves saved links when model enrichment fails", async () => {
  saved = [{ artworkId: "saved", exhibition: { slug: "existing", title: "Existing" } }];
  vi.mocked(listPremadeArtworks).mockRejectedValue(new Error("offline"));
  expect(await getExploreStatus(["saved", catalog[0].artwork.id])).toEqual(saved);
});

it("combines saved exhibitions with every matching built-in gallery without duplicates", async () => {
  const artworkId = catalog[0].artwork.id;
  saved = [{ artworkId, exhibition: { slug: galleries[0].slug, title: galleries[0].title } }];
  const extra = { ...galleries[0], id: "second-gallery", slug: "second-gallery", title: "Second gallery" };
  vi.mocked(requestService).mockImplementation(async (_service, path) => ({
    items: path.includes("explore?") ? saved : path.endsWith("/placements") ? [] : [...galleries, extra],
  }));
  const [status] = await getExploreStatus([artworkId]);
  expect(status.exhibitions).toEqual([
    { slug: galleries[0].slug, title: galleries[0].title, thumbnailUrl: `/pre-made-models/${getExhibitionRoomOption(galleries[0].roomTemplateId)?.thumbnailFile}` },
    { slug: extra.slug, title: extra.title, thumbnailUrl: `/pre-made-models/${getExhibitionRoomOption(extra.roomTemplateId)?.thumbnailFile}` },
  ]);
});

it("adds a saved exhibition's scene thumbnail even for artworks outside the built-in catalog", async () => {
  saved = [{ artworkId: "saved", exhibition: { slug: "custom", title: "Custom" } }];
  vi.mocked(requestService).mockImplementation(async (_service, path) => ({
    items: path.includes("explore?") ? saved : [{ ...galleries[0], slug: "custom", scene: { imagePlacements: [{ imageUrl: "/img/exhibition-cover.jpg" }] } }],
  }));
  const [status] = await getExploreStatus(["saved"]);
  expect(status.exhibitions?.[0].thumbnailUrl).toBe("/img/exhibition-cover.jpg");
});

it("does not link original artworks to any default placeholder template", async () => {
  vi.mocked(requestService).mockImplementation(async (_service, path) => ({ items: path.includes("explore?") ? [] : path.endsWith("/placements") ? [] : galleries.map(gallery => ({ ...gallery, scene: {} })) }));
  const ids = catalog.map(entry => entry.artwork.id);
  expect((await getExploreStatus(ids)).every(item => item.exhibition === null)).toBe(true);
});
