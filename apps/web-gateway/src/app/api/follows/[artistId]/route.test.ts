import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, toggle } = vi.hoisted(() => ({ auth: vi.fn(), toggle: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/recommendation.client", () => ({ toggleNetworkFollow: toggle }));
import { POST } from "./route";

const user = { id: "u1", artistId: "a1", role: "artist" };
const call = (artistId: string) =>
  POST(new NextRequest(`http://localhost/api/follows/${artistId}`, { method: "POST" }), { params: Promise.resolve({ artistId }) });

beforeEach(() => { vi.resetAllMocks(); auth.mockResolvedValue(user); });

it("an artist can't follow their own profile", async () => {
  const res = await call("a1");
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "You can't follow your own artist profile" });
  expect(toggle).not.toHaveBeenCalled();
});

it("the same artist can follow another artist", async () => {
  toggle.mockResolvedValue({ following: true });
  const res = await call("a2");
  expect(res.status).toBe(200);
  expect(toggle).toHaveBeenCalledWith("u1", "a2");
});

it("signed out is 401", async () => {
  auth.mockResolvedValue(null);
  expect((await call("a2")).status).toBe(401);
  expect(toggle).not.toHaveBeenCalled();
});
