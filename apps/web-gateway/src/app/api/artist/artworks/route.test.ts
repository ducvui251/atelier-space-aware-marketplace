import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, list, create } = vi.hoisted(() => ({ auth: vi.fn(), list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({
  getAuthUser: auth,
  requireRole: (user: { role: string } | null) => user?.role === "artist" ? null : "Forbidden",
}));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ listArtistArtworks: list, createArtwork: create }));
const exhibitions = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/artwork-exhibitions", () => ({ exhibitionsByArtwork: exhibitions }));
const placedIds = vi.hoisted(() => ({ lookup: vi.fn(), TooManyPlacedError: class extends Error {} }));
vi.mock("@/lib/server/artist-placed-ids", () => ({ artistPlacedArtworkIds: placedIds.lookup, TooManyPlacedError: placedIds.TooManyPlacedError }));
import { GET, POST } from "./route";

const artist = { id: "11111111-1111-4111-8111-111111111111", artistId: "22222222-2222-4222-8222-222222222222", role: "artist" };
const request = (query = "") => new NextRequest(`http://localhost/api/artist/artworks${query}`);
beforeEach(() => { vi.resetAllMocks(); auth.mockResolvedValue(artist); });

it("rejects invalid pagination and artists without a profile before calling the service", async () => {
  for (const query of ["?page=0", "?page=no", "?page=1.5", "?limit=61", "?limit="]) {
    expect((await GET(request(query))).status).toBe(400);
  }
  auth.mockResolvedValue({ ...artist, artistId: undefined });
  expect((await GET(request())).status).toBe(403);
  expect(list).not.toHaveBeenCalled();
});

it("preserves search and metadata while deriving ownership from the session", async () => {
  const result = { items: [], total: 48, page: 2, limit: 24, totalPages: 2, hasNextPage: false };
  list.mockResolvedValue(result);
  const response = await GET(request("?page=2&limit=24&q=blue&artistId=forged"));
  expect(list).toHaveBeenCalledWith(artist.artistId, { page: 2, limit: 24, q: "blue" });
  expect(await response.json()).toEqual(result);
});

it("adds which exhibitions each listed work hangs in, and leaves the field out when that lookup failed", async () => {
  list.mockResolvedValue({ items: [{ id: "w1" }, { id: "w2" }], total: 2 });
  exhibitions.mockResolvedValue({ w1: [{ slug: "morning", title: "The Morning Room" }], w2: [] });
  const body = await (await GET(request())).json();
  expect(exhibitions).toHaveBeenCalledWith(["w1", "w2"]);
  expect(body.exhibitionsByArtwork).toEqual({ w1: [{ slug: "morning", title: "The Morning Room" }], w2: [] });
  exhibitions.mockResolvedValue(undefined);
  expect("exhibitionsByArtwork" in (await (await GET(request())).json())).toBe(false);
});

it("filters by exhibition with the exhibited ids the gateway works out, never ones sent by the browser", async () => {
  list.mockResolvedValue({ items: [], total: 0 });
  placedIds.lookup.mockResolvedValue(["w1", "w2"]);
  await GET(request("?placement=in&placedIds=forged"));
  expect(placedIds.lookup).toHaveBeenCalledWith(artist.artistId);
  expect(list).toHaveBeenCalledWith(artist.artistId, { placement: "in", placedIds: ["w1", "w2"] });
  expect((await GET(request("?placement=sideways"))).status).toBe(400);
});

it("does not look up exhibitions when no exhibition filter is asked for", async () => {
  list.mockResolvedValue({ items: [], total: 0 });
  await GET(request());
  expect(placedIds.lookup).not.toHaveBeenCalled();
});

it("answers 503 (not a wrong list) when the exhibitions cannot be checked, and 400 when too many works are exhibited", async () => {
  placedIds.lookup.mockRejectedValue(new Error("down"));
  expect((await GET(request("?placement=out"))).status).toBe(503);
  placedIds.lookup.mockRejectedValue(new placedIds.TooManyPlacedError("too many"));
  expect((await GET(request("?placement=out"))).status).toBe(400);
  expect(list).not.toHaveBeenCalled();
});

it("forwards a verification status filter and rejects unknown statuses", async () => {
  list.mockResolvedValue({ items: [], total: 0 });
  await GET(request("?status=rejected&page=1"));
  expect(list).toHaveBeenCalledWith(artist.artistId, { page: 1, status: "rejected" });
  for (const query of ["?status=all", "?status=approved", "?status="]) {
    expect((await GET(request(query))).status).toBe(400);
  }
});

it("keeps signed actor authorization on artwork creation", async () => {
  create.mockResolvedValue({ id: "new-artwork" });
  const response = await POST(new NextRequest("http://localhost/api/artist/artworks", {
    method: "POST", body: JSON.stringify({ title: "Blue", artistId: "forged" }),
  }));
  expect(response.status).toBe(201);
  expect(create).toHaveBeenCalledWith({ title: "Blue", artistId: artist.artistId }, artist);
});
