import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ audience: vi.fn(), exhibition: vi.fn(), placements: vi.fn(), artwork: vi.fn() }));
vi.mock("@/lib/server/exhibition-access", () => ({
  getExhibitionViewer: async (request?: Request) => ({ audience: await mocks.audience(request) }),
  exhibitionLookups: { isAcceptedMember: async () => false, isHostSuspended: async () => false },
}));
vi.mock("@/lib/gateway/clients/exhibition.client", () => ({ findExhibitionById: mocks.exhibition, listExhibitionPlacements: mocks.placements }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ findArtwork: mocks.artwork }));
import { GET } from "./route";
const context = { params: Promise.resolve({ id: "gallery" }) };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.audience.mockResolvedValue("artist");
  mocks.exhibition.mockResolvedValue({ type: "public", status: "artists" });
  mocks.placements.mockResolvedValue([{ id: "placement", artworkId: "art", wallId: "slot" }]);
  mocks.artwork.mockResolvedValue({ id: "art", verificationStatus: "verified" });
});
it("returns the saved artwork and invalidates its revision when the slot changes", async () => {
  const first = await GET(new NextRequest("http://localhost/api/exhibitions/gallery/live"), context);
  expect((await first.json()).placedArtworks[0].artwork.id).toBe("art");
  expect(first.headers.get("cache-control")).toContain("no-store");
  const etag = first.headers.get("etag")!;
  mocks.artwork.mockClear();
  const unchanged = await GET(new NextRequest("http://localhost/api/exhibitions/gallery/live", { headers: { "if-none-match": etag } }), context);
  expect(unchanged.status).toBe(304);
  expect(mocks.artwork).not.toHaveBeenCalled();
  mocks.placements.mockResolvedValue([]);
  const withdrawn = await GET(new NextRequest("http://localhost/api/exhibitions/gallery/live", { headers: { "if-none-match": etag } }), context);
  expect(withdrawn.status).toBe(200);
  expect((await withdrawn.json()).placedArtworks).toEqual([]);
  expect(withdrawn.headers.get("etag")).not.toBe(etag);
});
it("rechecks access before honoring a cached revision", async () => {
  mocks.audience.mockResolvedValue("public");
  const denied = await GET(new NextRequest("http://localhost/api/exhibitions/gallery/live", { headers: { "if-none-match": '"previous"' } }), context);
  expect(denied.status).toBe(404);
  expect(mocks.placements).not.toHaveBeenCalled();
});
it("returns a retryable failure rather than an empty gallery when artwork loading fails", async () => {
  mocks.artwork.mockRejectedValue(new Error("Service unavailable"));
  expect((await GET(new NextRequest("http://localhost/api/exhibitions/gallery/live"), context)).status).toBe(503);
});
it("keeps access lookup outages retryable and authenticates the actual request", async () => {
  const request = new NextRequest("http://localhost/api/exhibitions/gallery/live", { headers: { authorization: "Bearer session" } });
  mocks.audience.mockRejectedValue(new Error("Verification service unavailable"));
  expect((await GET(request, context)).status).toBe(503);
  expect(mocks.audience).toHaveBeenCalledWith(request);
  expect(mocks.placements).not.toHaveBeenCalled();
});
