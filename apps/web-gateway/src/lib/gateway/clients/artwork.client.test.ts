import { beforeEach, expect, it, vi } from "vitest";

const requestService = vi.hoisted(() => vi.fn());
vi.mock("../http-client", () => ({ requestService, ServiceClientError: class extends Error {} }));

import { listArtworks, listArtworksByIds, listFeaturedArtworks } from "./artwork.client";

const items = Array.from({ length: 12 }, (_, i) => ({ id: `a${i}`, availability: i === 1 ? "sold" : "available" }));

beforeEach(() => {
  requestService.mockReset();
  requestService.mockResolvedValue({ items, total: items.length });
});

it("keeps the available works and defaults to six", async () => {
  const featured = await listFeaturedArtworks();
  expect(featured).toHaveLength(6);
  expect(featured.map((a) => a.id)).toEqual(["a0", "a2", "a3", "a4", "a5", "a6"]);
});

it("takes a larger pool when asked, with one catalog call", async () => {
  const pool = await listFeaturedArtworks(10);
  expect(pool).toHaveLength(10);
  expect(requestService).toHaveBeenCalledTimes(1);
});

it("narrows the full-list read with limit, availability and style instead of pulling the catalog", async () => {
  await listArtworks({ availability: "available", limit: 10, style: ["Landscape", "Abstract"] });
  expect(requestService).toHaveBeenLastCalledWith("artist-artwork", "/v1/artist-artwork/artworks?pricing=effective&limit=10&availability=available&style=Landscape%2CAbstract");
  await listArtworks();
  expect(requestService).toHaveBeenLastCalledWith("artist-artwork", "/v1/artist-artwork/artworks?pricing=effective");
});

it("looks artworks up by id in one call, and not at all for an empty list", async () => {
  expect(await listArtworksByIds([])).toEqual([]);
  expect(requestService).not.toHaveBeenCalled();
  await listArtworksByIds(["x", "y"]);
  expect(requestService).toHaveBeenCalledWith("artist-artwork", "/v1/artist-artwork/artworks?pricing=effective&ids=x,y");
});
