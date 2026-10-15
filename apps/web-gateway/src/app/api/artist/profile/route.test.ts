import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const { auth, update } = vi.hoisted(() => ({ auth: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth, requireRole: (user: { role: string } | null) => user?.role === "artist" ? null : "Forbidden" }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ updateArtistProfile: update }));
import { PATCH } from "./route";
const artist = { id: "11111111-1111-4111-8111-111111111111", artistId: "22222222-2222-4222-8222-222222222222", role: "artist" };
const base = "https://fixture.supabase.co";
const imageUrl = `${base}/storage/v1/object/public/artwork-images/artist-${artist.id}/${"a".repeat(64)}.png`;
const request = (body: unknown) => new NextRequest("http://localhost/api/artist/profile", { method: "PATCH", body: JSON.stringify(body) });
beforeEach(() => { vi.resetAllMocks(); auth.mockResolvedValue(artist); vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", base); });

it("rejects anonymous users, unmapped artists, and foreign avatar URLs", async () => {
  auth.mockResolvedValue(null);
  expect((await PATCH(request({ imageUrl }))).status).toBe(401);
  auth.mockResolvedValue({ ...artist, artistId: undefined });
  expect((await PATCH(request({ imageUrl }))).status).toBe(403);
  auth.mockResolvedValue(artist);
  expect((await PATCH(request({ imageUrl: "https://example.com/image.png" }))).status).toBe(400);
  expect((await PATCH(request({}))).status).toBe(400);
  expect(update).not.toHaveBeenCalled();
});

it("saves only the avatar to the authenticated artist with a signed actor", async () => {
  update.mockResolvedValue({ id: artist.artistId, imageUrl });
  const response = await PATCH(request({ imageUrl, artistId: "forged", displayName: "forged" }));
  expect(response.status).toBe(200);
  expect(update).toHaveBeenCalledWith(artist.artistId, { imageUrl }, artist);
  expect(await response.json()).toEqual({ artist: { id: artist.artistId, imageUrl } });
});

it("returns a retryable error when the service is unavailable", async () => {
  update.mockRejectedValue(new Error("private service error"));
  expect((await PATCH(request({ imageUrl }))).status).toBe(503);
});
