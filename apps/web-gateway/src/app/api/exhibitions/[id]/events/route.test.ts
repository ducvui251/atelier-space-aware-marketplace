import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ audience: vi.fn(), exhibition: vi.fn(), fetch: vi.fn() }));
vi.mock("@atelier/config", () => ({ getServiceConfig: () => ({ baseUrl: "http://room-preview:4107" }) }));
vi.mock("@/lib/server/exhibition-access", () => ({
  getExhibitionViewer: async (request?: Request) => ({ audience: await mocks.audience(request) }),
  exhibitionLookups: { isAcceptedMember: async () => false, isHostSuspended: async () => false },
}));
vi.mock("@/lib/gateway/clients/exhibition.client", () => ({ findExhibitionById: mocks.exhibition }));
import { GET } from "./route";
const context = { params: Promise.resolve({ id: "gallery" }) };
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.audience.mockResolvedValue("artist");
  mocks.exhibition.mockResolvedValue({ type: "public", status: "artists" });
});
afterEach(() => vi.unstubAllGlobals());
it("denies artist-only streams before opening any backend connection", async () => {
  mocks.audience.mockResolvedValue("public");
  const response = await GET(new NextRequest("http://localhost/api/exhibitions/gallery/events"), context);
  expect(response.status).toBe(404);
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("forwards SSE without exposing the internal service token", async () => {
  mocks.fetch.mockResolvedValue(new Response("event: ready\ndata: {}\n\nevent: changed\ndata: {}\n\n"));
  const response = await GET(new NextRequest("http://localhost/api/exhibitions/gallery/events"), context);
  expect(response.headers.get("content-type")).toBe("text/event-stream");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("x-service-token")).toBeNull();
  expect(await response.text()).toContain("event: changed");
  expect(mocks.fetch.mock.calls[0][0]).toBe("http://room-preview:4107/v1/room-preview/exhibitions/gallery/events");
});
it("fails safely if the backend event stream is unavailable", async () => {
  mocks.fetch.mockRejectedValue(new Error("Connection refused"));
  expect((await GET(new NextRequest("http://localhost/api/exhibitions/gallery/events"), context)).status).toBe(503);
});
