import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceClientError } from "@/lib/gateway/http-client";

const getAuthUser = vi.fn();
const saveHomeMusic = vi.fn();
vi.mock("@/lib/server/auth", async () => ({
  getAuthUser: (...args: unknown[]) => getAuthUser(...args),
  requireRole: (user: { role: string } | null, roles: string[]) => (!user ? "Unauthorized" : roles.includes(user.role) ? null : "Forbidden"),
}));
vi.mock("@/lib/gateway/clients/admin.client", () => ({ saveHomeMusic: (id: string | null) => saveHomeMusic(id) }));

import { PUT } from "./route";

const id = "3f2b8c1e-5d4a-4e6b-9a7c-1b2d3e4f5a6b";
const call = (body: unknown) => PUT(new NextRequest("http://localhost/api/admin/config/music", { method: "PUT", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  getAuthUser.mockResolvedValue({ id: "admin-1", role: "admin" });
  saveHomeMusic.mockImplementation(async (trackId: string | null) => ({ trackId }));
});

describe("PUT /api/admin/config/music", () => {
  it("is for admins only", async () => {
    getAuthUser.mockResolvedValue({ id: "a", role: "artist" });
    expect((await call({ trackId: id })).status).toBe(403);
    expect(saveHomeMusic).not.toHaveBeenCalled();
  });

  it("sets and clears the homepage track", async () => {
    expect(await (await call({ trackId: id })).json()).toEqual({ trackId: id });
    expect(await (await call({ trackId: null })).json()).toEqual({ trackId: null });
  });

  it("answers 400 for a body that is not a track id or null", async () => {
    expect((await call({ trackId: "abc" })).status).toBe(400);
    expect((await call({})).status).toBe(400);
  });

  it("passes the library's refusal of an unknown track on as 400", async () => {
    saveHomeMusic.mockRejectedValue(new ServiceClientError("That track is not in the library", "admin", 400, "c1"));
    const res = await call({ trackId: id });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/not in the library/);
  });
});
