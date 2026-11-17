import { beforeEach, describe, expect, it, vi } from "vitest";

const listPublishedExhibitions = vi.fn();
vi.mock("@/lib/gateway/clients/exhibition.client", () => ({ listPublishedExhibitions: () => listPublishedExhibitions() }));

import { GET } from "./route";

describe("GET /api/exhibitions/latest", () => {
  beforeEach(() => { listPublishedExhibitions.mockReset(); });

  it("answers the latest published exhibition with what the walk-in shows: title, the room's still, how many works", async () => {
    listPublishedExhibitions.mockResolvedValue([
      { slug: "spring", title: "Spring", status: "published", updatedAt: "2026-04-01T00:00:00Z", roomTemplateId: "art-gallery", artworkCount: 3 },
      { slug: "autumn", title: "Autumn", status: "published", updatedAt: "2026-09-01T00:00:00Z", roomTemplateId: "art-gallery", artworkCount: 12 },
    ]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    expect(await res.json()).toEqual({ slug: "autumn", title: "Autumn", imageUrl: "/pre-made-models/art-gallery.png", count: 12 });
  });

  it("a room with no render of its own answers the gallery photo", async () => {
    listPublishedExhibitions.mockResolvedValue([{ slug: "cube", title: "Cube", status: "published", updatedAt: "2026-09-01T00:00:00Z", roomTemplateId: "no-such-room", artworkCount: 0 }]);
    expect(await (await GET()).json()).toEqual({ slug: "cube", title: "Cube", imageUrl: "/stage/exhibitions-1920.webp", count: 0 });
  });

  it("answers { slug: null } with 200 when there is none or the service fails", async () => {
    listPublishedExhibitions.mockResolvedValue([]);
    expect(await (await GET()).json()).toEqual({ slug: null });
    listPublishedExhibitions.mockRejectedValue(new Error("boom"));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store"); // a failure is not cached: the next visit asks again
    expect(await res.json()).toEqual({ slug: null });
  });
});
