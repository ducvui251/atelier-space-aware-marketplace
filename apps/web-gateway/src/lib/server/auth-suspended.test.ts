import { beforeEach, describe, expect, it, vi } from "vitest";

const sync = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getSession: async () => ({ data: { session: null } }), // no cookie session: the plain getUser path
      getUser: async () => ({ error: null, data: { user: { id: "auth-1", email: "a@b.c", user_metadata: {} } } }),
    },
  }),
}));
vi.mock("@/lib/gateway/http-client", () => ({ requestService: sync }));

import { getAuthUser } from "./auth";

const req = new Request("http://localhost/api/x");
const profile = { id: "auth-1", fullName: "A", email: "a@b.c", role: "buyer", createdAt: "2026-01-01" };

beforeEach(() => sync.mockReset());

describe("getAuthUser and suspended accounts", () => {
  it("returns null for a suspended user, so every route answers 401", async () => {
    sync.mockResolvedValue({ user: { ...profile, suspendedAt: "2026-10-12T00:00:00Z", suspensionReason: "fraud" } });
    expect(await getAuthUser(req)).toBeNull();
  });

  it("lets /api/account/me see the suspension with allowSuspended", async () => {
    sync.mockResolvedValue({ user: { ...profile, suspendedAt: "2026-10-12T00:00:00Z", suspensionReason: "fraud" } });
    const user = await getAuthUser(req, { allowSuspended: true });
    expect(user?.suspension).toEqual({ reason: "fraud" });
    expect(user?.id).toBe("auth-1");
  });

  it("leaves an active user untouched", async () => {
    sync.mockResolvedValue({ user: profile });
    const user = await getAuthUser(req);
    expect(user).toEqual(profile);
    expect(user).not.toHaveProperty("suspension");
  });

  it("re-reads the account on every call: a user suspended mid-session fails the very next request", async () => {
    sync.mockResolvedValueOnce({ user: profile }).mockResolvedValueOnce({ user: { ...profile, suspendedAt: "2026-10-12T00:00:00Z", suspensionReason: "x" } });
    expect(await getAuthUser(req)).not.toBeNull();
    expect(await getAuthUser(req)).toBeNull();
    expect(sync).toHaveBeenCalledTimes(2);
  });
});
