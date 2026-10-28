import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getAuthUser = vi.fn();
const listMusicTracks = vi.fn();
vi.mock("@/lib/server/auth", async () => ({
  getAuthUser: (...args: unknown[]) => getAuthUser(...args),
  requireRole: (user: { role: string } | null, roles: string[]) => (!user ? "Unauthorized" : roles.includes(user.role) ? null : "Forbidden"),
}));
vi.mock("@/lib/gateway/clients/admin.client", () => ({ listMusicTracks: () => listMusicTracks() }));

import { GET } from "./route";

const call = () => GET(new NextRequest("http://localhost/api/music/tracks"));

beforeEach(() => {
  vi.clearAllMocks();
  listMusicTracks.mockResolvedValue({ items: [{ id: "a", title: "Air" }], total: 1 });
});

describe("GET /api/music/tracks", () => {
  it("lists the library for admins and artists", async () => {
    for (const role of ["admin", "artist"]) {
      getAuthUser.mockResolvedValue({ id: "u", role });
      const res = await call();
      expect(res.status).toBe(200);
      expect((await res.json()).total).toBe(1);
    }
  });

  it("is closed to customers and visitors", async () => {
    getAuthUser.mockResolvedValue({ id: "u", role: "customer" });
    expect((await call()).status).toBe(403);
    getAuthUser.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
  });
});
