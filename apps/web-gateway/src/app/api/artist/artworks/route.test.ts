import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, list, create } = vi.hoisted(() => ({ auth: vi.fn(), list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({
  getAuthUser: auth,
  requireRole: (user: { role: string } | null) => user?.role === "artist" ? null : "Forbidden",
}));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ listArtistArtworks: list, createArtwork: create }));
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
