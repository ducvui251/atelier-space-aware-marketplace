import { beforeEach, expect, it, vi } from "vitest";

const requestService = vi.hoisted(() => vi.fn());
vi.mock("../http-client", () => ({ requestService, ServiceClientError: class extends Error {} }));

import { listFeaturedArtworks } from "./artwork.client";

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
