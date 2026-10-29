import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const searchCatalogArtworks = vi.fn();
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ searchCatalogArtworks: (query: unknown) => searchCatalogArtworks(query) }));

import { GET } from "./route";

const call = (search = "") => GET(new NextRequest(`http://localhost/api/artworks/search${search}`));
const page = (items: unknown[], extra: Record<string, unknown> = {}) => ({ items, total: items.length, page: 1, limit: 18, totalPages: 1, ...extra });

beforeEach(() => {
  vi.clearAllMocks();
  searchCatalogArtworks.mockResolvedValue(page([{ id: "a" }, { id: "b" }], { total: 40, totalPages: 3 }));
});

describe("GET /api/artworks/search", () => {
  it("runs the same catalog search the artworks page runs for those filters", async () => {
    await call("?style=Oil,Fresco&price=under-250&exhibition=yes&page=2");
    expect(searchCatalogArtworks).toHaveBeenCalledWith(expect.objectContaining({ style: "Oil,Fresco", priceRanges: "0-250", inExhibition: "true", page: 2, limit: 18, exploreFirst: "true" }));
  });

  it("answers one page of works with the totals the grid and pager need, never cached", async () => {
    const res = await call("?page=2");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ items: [{ id: "a" }, { id: "b" }], total: 40, page: 2, totalPages: 3 });
  });

  it("shows the last page when the page asked for is past the end (a filter shrank the results)", async () => {
    searchCatalogArtworks.mockResolvedValue(page([], { total: 40, totalPages: 3 }));
    expect((await (await call("?page=99")).json()).page).toBe(3);
  });

  it("falls back to page 1 for a page that is not a number", async () => {
    await call("?page=abc");
    expect(searchCatalogArtworks).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }));
  });

  it("answers 503 with a message, not a crash, when the catalog is down", async () => {
    searchCatalogArtworks.mockRejectedValue(new Error("down"));
    const res = await call();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/catalog/i);
  });
});
