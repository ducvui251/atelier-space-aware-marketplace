import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getAuthUser = vi.fn();
const deleteMusicTrack = vi.fn();
vi.mock("@/lib/server/auth", async () => ({
  getAuthUser: (...args: unknown[]) => getAuthUser(...args),
  requireRole: (user: { role: string } | null, roles: string[]) => (!user ? "Unauthorized" : roles.includes(user.role) ? null : "Forbidden"),
}));
vi.mock("@/lib/gateway/clients/admin.client", () => ({ deleteMusicTrack: (id: string) => deleteMusicTrack(id) }));
const rm = vi.fn();
vi.mock("node:fs/promises", () => ({ rm: (...args: unknown[]) => rm(...args) }));

import { DELETE } from "./route";

const id = "3f2b8c1e-5d4a-4e6b-9a7c-1b2d3e4f5a6b";
const call = (value: string) => DELETE(new NextRequest(`http://localhost/api/admin/music/${value}`, { method: "DELETE" }), { params: Promise.resolve({ id: value }) });

beforeEach(() => {
  vi.clearAllMocks();
  getAuthUser.mockResolvedValue({ id: "admin-1", role: "admin" });
  deleteMusicTrack.mockResolvedValue({ removed: true });
});

describe("DELETE /api/admin/music/[id]", () => {
  it("is for admins only", async () => {
    getAuthUser.mockResolvedValue({ id: "a", role: "artist" });
    expect((await call(id)).status).toBe(403);
    expect(deleteMusicTrack).not.toHaveBeenCalled();
  });

  it("removes the record and then the file", async () => {
    const res = await call(id);
    expect(res.status).toBe(200);
    expect(deleteMusicTrack).toHaveBeenCalledWith(id);
    expect(String(rm.mock.calls[0][0]).replace(/\\/g, "/")).toMatch(new RegExp(`${id}\\.mp3$`));
  });

  it("answers 404 for an unknown track and for anything that is not an id, without deleting any file", async () => {
    deleteMusicTrack.mockResolvedValue({ removed: false });
    expect((await call(id)).status).toBe(404);
    expect((await call("..%2F..%2Fetc")).status).toBe(404);
    expect(rm).not.toHaveBeenCalled();
  });
});
