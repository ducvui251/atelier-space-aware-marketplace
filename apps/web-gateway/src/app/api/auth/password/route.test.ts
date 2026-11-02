import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, verify, verifierUpdate, verifierSignOut, cookieUpdate, cookieSignOut, limit } = vi.hoisted(() => ({
  auth: vi.fn(), verify: vi.fn(), verifierUpdate: vi.fn(), verifierSignOut: vi.fn(), cookieUpdate: vi.fn(), cookieSignOut: vi.fn(), limit: vi.fn(),
}));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { updateUser: cookieUpdate, signOut: cookieSignOut } }),
  createVerifier: () => ({ auth: { signInWithPassword: verify, updateUser: verifierUpdate, signOut: verifierSignOut } }),
}));
vi.mock("@/lib/server/rate-limit", () => ({ rateLimit: limit, clientKey: (_request: unknown, scope: string) => `${scope}:ip` }));
import { POST } from "./route";

const user = { id: "11111111-1111-4111-8111-111111111111", email: "vui1@gmail.com", role: "buyer" };
const post = (body: unknown) => POST(new NextRequest("http://localhost/api/auth/password", { method: "POST", body: JSON.stringify(body) }));
const change = { currentPassword: "123456", newPassword: "a-better-one" };

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue(user);
  limit.mockReturnValue({ ok: true, retryAfterSeconds: 0 });
  verify.mockResolvedValue({ error: null });
  verifierUpdate.mockResolvedValue({ error: null });
  verifierSignOut.mockResolvedValue({ error: null });
  cookieSignOut.mockResolvedValue({ error: null });
});

it("changes the password after checking the current one, then signs the other devices out", async () => {
  const response = await post(change);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true });
  expect(verify).toHaveBeenCalledWith({ email: user.email, password: "123456" });
  expect(verifierUpdate).toHaveBeenCalledWith({ password: "a-better-one" });
  expect(cookieSignOut).toHaveBeenCalledWith({ scope: "others" });
  expect(verify.mock.invocationCallOrder[0]).toBeLessThan(verifierUpdate.mock.invocationCallOrder[0]);
});

it("sets the new password through the seconds-old session the check just made, not through the visitor's possibly days-old cookie session", async () => {
  // Supabase's "secure password change" setting wants a recent session; the cookie client is only used to sign the others out.
  await post(change);
  expect(verifierUpdate).toHaveBeenCalledTimes(1);
  expect(cookieUpdate).not.toHaveBeenCalled();
});

it("throws the check's own session away again, with a local-only sign-out that cannot touch the visitor's real session", async () => {
  await post(change);
  expect(verifierSignOut).toHaveBeenCalledWith({ scope: "local" });
  expect(verifierSignOut).not.toHaveBeenCalledWith({ scope: "global" });
  expect(verifierSignOut).not.toHaveBeenCalledWith(undefined);
});

it("also throws it away when Supabase refuses the new password, so no orphan session is left behind", async () => {
  verifierUpdate.mockResolvedValue({ error: { message: "Password is too easy to guess", status: 422 } });
  const response = await post(change);
  expect(response.status).toBe(400);
  expect((await response.json()).error).toBe("Password is too easy to guess");
  expect(verifierSignOut).toHaveBeenCalledWith({ scope: "local" });
  expect(cookieSignOut).not.toHaveBeenCalled();
});

it("turns a visitor away before looking at the body", async () => {
  auth.mockResolvedValue(null);
  expect((await post(change)).status).toBe(401);
  expect(verify).not.toHaveBeenCalled();
});

it("says so when the current password is wrong and changes nothing", async () => {
  verify.mockResolvedValue({ error: { message: "Invalid login credentials", status: 400 } });
  const response = await post(change);
  expect(response.status).toBe(400);
  expect((await response.json()).error).toBe("Current password is incorrect");
  expect(verifierUpdate).not.toHaveBeenCalled();
});

it("rejects a short, unchanged or over-long new password before any Supabase call", async () => {
  expect((await post({ currentPassword: "123456", newPassword: "short" })).status).toBe(400);
  expect((await post({ currentPassword: "same-password", newPassword: "same-password" })).status).toBe(400);
  expect((await post({ currentPassword: "123456", newPassword: "a".repeat(73) })).status).toBe(400);
  expect((await post({ currentPassword: "x".repeat(129), newPassword: "a-better-one" })).status).toBe(400);
  expect((await post({ newPassword: "a-better-one" })).status).toBe(400);
  expect(verify).not.toHaveBeenCalled();
});

it("limits tries per visitor and per account, so a stolen session cannot guess the old password", async () => {
  limit.mockReturnValueOnce({ ok: true, retryAfterSeconds: 0 }).mockReturnValueOnce({ ok: false, retryAfterSeconds: 30 });
  const response = await post(change);
  expect(response.status).toBe(429);
  expect(limit.mock.calls.map((call) => call[0])).toEqual(["password:ip", `password-user:${user.id}`]);
  expect(verify).not.toHaveBeenCalled();
});

it("reports an outage as 503", async () => {
  verify.mockRejectedValue(new Error("fetch failed"));
  expect((await post(change)).status).toBe(503);
});

it("still succeeds when signing the other devices out fails, since the password is already changed", async () => {
  cookieSignOut.mockRejectedValue(new Error("network"));
  expect((await post(change)).status).toBe(200);
});
