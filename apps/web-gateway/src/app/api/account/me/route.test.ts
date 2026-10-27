import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, request, artistUpdate, authUpdate } = vi.hoisted(() => ({ auth: vi.fn(), request: vi.fn(), artistUpdate: vi.fn(), authUpdate: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth, publicUser: (u: unknown) => u }));
vi.mock("@/lib/gateway/http-client", async (original) => ({ ...(await original<typeof import("@/lib/gateway/http-client")>()), requestService: request }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ findArtist: vi.fn(), updateArtistProfile: artistUpdate }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { updateUser: authUpdate } }) }));
vi.mock("@atelier/config/principal", () => ({ signPrincipal: () => "signed" }));
import { ServiceClientError } from "@/lib/gateway/http-client";
import { PATCH } from "./route";

const artist = { id: "11111111-1111-4111-8111-111111111111", role: "artist", artistId: "22222222-2222-4222-8222-222222222222" };
const patch = (body: unknown) => PATCH(new NextRequest("http://localhost/api/account/me", { method: "PATCH", body: JSON.stringify(body) }));
const save = { fullName: "New Name", bio: "About me", portfolioUrl: "https://example.org" };
const SAVE_ERROR = "Couldn't save right now. Please try again.";

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue(artist);
  request.mockResolvedValue({ user: { ...artist, fullName: "New Name" } });
  artistUpdate.mockResolvedValue({ id: artist.artistId, displayName: "New Name" });
  authUpdate.mockResolvedValue({});
});

it("saves the profile, giving both upstream calls room to answer on a busy server", async () => {
  const response = await patch(save);
  expect(response.status).toBe(200);
  expect((await response.json()).artistProfile).toEqual({ id: artist.artistId, displayName: "New Name" });
  expect(request.mock.calls[0][2]).toMatchObject({ method: "PATCH", timeoutMs: 8000 });
  expect(artistUpdate.mock.calls[0][3]).toEqual({ timeoutMs: 8000 });
});

it("turns an upstream timeout or outage into a clear 502 instead of an unhandled 500", async () => {
  request.mockRejectedValue(new ServiceClientError("aborted", "account", 503, "c1"));
  const response = await patch(save);
  expect(response.status).toBe(502);
  expect((await response.json()).error).toBe(SAVE_ERROR);

  request.mockResolvedValue({ user: artist });
  artistUpdate.mockRejectedValue(new Error("fetch failed"));
  const second = await patch(save);
  expect(second.status).toBe(502);
  expect((await second.json()).error).toBe(SAVE_ERROR);
});

it("passes a validation answer from the service through with its own status and message", async () => {
  artistUpdate.mockRejectedValue(new ServiceClientError("portfolioUrl must be a valid URL", "artist-artwork", 400, "c2"));
  const response = await patch(save);
  expect(response.status).toBe(400);
  expect((await response.json()).error).toBe("portfolioUrl must be a valid URL");
});

it("still rejects an empty name before calling any service", async () => {
  expect((await patch({ fullName: "   " })).status).toBe(400);
  expect(request).not.toHaveBeenCalled();
});
