import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), sync: vi.fn(), token: "" }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getSession: async () => ({ data: { session: { access_token: mocks.token } } }), getUser: mocks.getUser } }),
}));
vi.mock("@/lib/gateway/http-client", () => ({ requestService: mocks.sync }));

import { getAuthUser } from "./auth";
import { resetVerifiedUserCache } from "./verified-user-cache";

const jwt = (secondsFromNow: number) => `h.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + secondsFromNow })).toString("base64url")}.s`;
const profile = { id: "auth-1", fullName: "A", email: "a@b.c", role: "artist", createdAt: "2026-01-01" };
const req = () => new Request("http://localhost/api/x"); // a browser call: the session is in the cookies, no bearer header

beforeEach(() => {
  resetVerifiedUserCache();
  mocks.getUser.mockReset().mockResolvedValue({ error: null, data: { user: { id: "auth-1", email: "a@b.c", user_metadata: {} } } });
  mocks.sync.mockReset().mockResolvedValue({ user: profile });
  mocks.token = jwt(3600);
});

describe("getAuthUser verification sharing", () => {
  it("asks Supabase once for the calls of one page load, but still reads our own account every time", async () => {
    await Promise.all([getAuthUser(req()), getAuthUser(req()), getAuthUser(req())]);
    await getAuthUser(req());
    expect(mocks.getUser).toHaveBeenCalledTimes(1);
    expect(mocks.getUser).toHaveBeenCalledWith(mocks.token);
    expect(mocks.sync).toHaveBeenCalledTimes(4); // suspension still takes effect on the very next request
  });

  it("a user suspended mid-session still fails the next request even though Supabase was not asked again", async () => {
    expect(await getAuthUser(req())).not.toBeNull();
    mocks.sync.mockResolvedValue({ user: { ...profile, suspendedAt: "2026-11-06T00:00:00Z", suspensionReason: "x" } });
    expect(await getAuthUser(req())).toBeNull();
    expect(mocks.getUser).toHaveBeenCalledTimes(1);
  });

  it("does not trust a token Supabase rejected, and asks again next time", async () => {
    mocks.getUser.mockResolvedValueOnce({ error: { status: 401, message: "invalid" }, data: { user: null } });
    expect(await getAuthUser(req())).toBeNull();
    expect(await getAuthUser(req())).not.toBeNull();
    expect(mocks.getUser).toHaveBeenCalledTimes(2);
  });

  it("a bearer token is verified on its own, not through the cookie session", async () => {
    const bearer = jwt(1800);
    await getAuthUser(new Request("http://localhost/api/x", { headers: { authorization: `Bearer ${bearer}` } }));
    expect(mocks.getUser).toHaveBeenCalledWith(bearer);
  });
});
