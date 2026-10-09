import { beforeEach, describe, expect, it, vi } from "vitest";

const listPublishedExhibitions = vi.fn();
vi.mock("@/lib/gateway/clients/exhibition.client", () => ({ listPublishedExhibitions: () => listPublishedExhibitions() }));

import { GET } from "./route";

describe("GET /api/exhibitions/latest", () => {
  beforeEach(() => { listPublishedExhibitions.mockReset(); });

  it("answers the latest published exhibition's slug", async () => {
    listPublishedExhibitions.mockResolvedValue([
      { slug: "spring", status: "published", updatedAt: "2026-04-01T00:00:00Z" },
      { slug: "autumn", status: "published", updatedAt: "2026-09-01T00:00:00Z" },
    ]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    expect(await res.json()).toEqual({ slug: "autumn" });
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
