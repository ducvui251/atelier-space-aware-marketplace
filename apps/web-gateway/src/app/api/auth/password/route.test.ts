import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, verify, updateUser, signOut, limit } = vi.hoisted(() => ({ auth: vi.fn(), verify: vi.fn(), updateUser: vi.fn(), signOut: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { updateUser, signOut } }), createVerifier: () => ({ auth: { signInWithPassword: verify } }) }));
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
  updateUser.mockResolvedValue({ error: null });
  signOut.mockResolvedValue({ error: null });
});

it("changes the password after checking the current one, then signs the other devices out", async () => {
  const response = await post(change);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true });
  expect(verify).toHaveBeenCalledWith({ email: user.email, password: "123456" });
  expect(updateUser).toHaveBeenCalledWith({ password: "a-better-one" });
  expect(signOut).toHaveBeenCalledWith({ scope: "others" });
  expect(verify.mock.invocationCallOrder[0]).toBeLessThan(updateUser.mock.invocationCallOrder[0]);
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
  expect(updateUser).not.toHaveBeenCalled();
});

it("rejects a short or unchanged new password before any Supabase call", async () => {
  expect((await post({ currentPassword: "123456", newPassword: "short" })).status).toBe(400);
  expect((await post({ currentPassword: "same-password", newPassword: "same-password" })).status).toBe(400);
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

it("passes the reason Supabase gives when it refuses the new password, and reports an outage as 503", async () => {
  updateUser.mockResolvedValue({ error: { message: "Password is too easy to guess", status: 422 } });
  const refused = await post(change);
  expect(refused.status).toBe(400);
  expect((await refused.json()).error).toBe("Password is too easy to guess");

  verify.mockRejectedValue(new Error("fetch failed"));
  expect((await post(change)).status).toBe(503);
});

it("still succeeds when signing the other devices out fails, since the password is already changed", async () => {
  signOut.mockRejectedValue(new Error("network"));
  expect((await post(change)).status).toBe(200);
});
