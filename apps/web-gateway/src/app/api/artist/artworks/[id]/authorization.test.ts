import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, find, update } = vi.hoisted(() => ({ auth: vi.fn(), find: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth, requireRole: (user: { role: string } | null, roles: string[]) => !user ? "Unauthorized" : roles.includes(user.role) ? null : "Forbidden" }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ findArtwork: find, updateArtwork: update }));
import { PATCH } from "./route";

beforeEach(() => { vi.resetAllMocks(); });
const request = () => new NextRequest("http://localhost/api/artist/artworks/fixture", { method: "PATCH", body: JSON.stringify({ title: "Edit" }) });
const params = { params: Promise.resolve({ id: "fixture" }) };

it("rejects missing identity, wrong role and another artist's artwork before writing", async () => {
  auth.mockResolvedValue(null);
  expect((await PATCH(request(), params)).status).toBe(401);
  auth.mockResolvedValue({ role: "buyer" });
  expect((await PATCH(request(), params)).status).toBe(403);
  auth.mockResolvedValue({ role: "artist", artistId: "owner" });
  find.mockResolvedValue({ artistId: "another" });
  expect((await PATCH(request(), params)).status).toBe(403);
  expect(update).not.toHaveBeenCalled();
});

it("forwards the authenticated owner assertion with an allowed update", async () => {
  const user = { id: "identity", role: "artist", artistId: "owner" };
  auth.mockResolvedValue(user);
  find.mockResolvedValue({ artistId: "owner" });
  update.mockResolvedValue({ title: "Edit" });
  expect((await PATCH(request(), params)).status).toBe(200);
  expect(update).toHaveBeenCalledWith("fixture", { title: "Edit" }, user);
});
