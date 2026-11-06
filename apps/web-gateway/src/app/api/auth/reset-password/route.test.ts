import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { verifyOtp, updateUser, signOut, limit } = vi.hoisted(() => ({ verifyOtp: vi.fn(), updateUser: vi.fn(), signOut: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createVerifier: () => ({ auth: { verifyOtp, updateUser, signOut } }) }));
vi.mock("@/lib/server/rate-limit", () => ({ rateLimit: limit, clientKey: (_request: unknown, scope: string) => `${scope}:ip` }));
import { POST } from "./route";

const post = (body: unknown) => POST(new NextRequest("http://localhost/api/auth/reset-password", { method: "POST", body: JSON.stringify(body) }));
const reset = { email: "vui1@gmail.com", code: "123456", newPassword: "a-better-one" };

beforeEach(() => {
  vi.resetAllMocks();
  limit.mockReturnValue({ ok: true, retryAfterSeconds: 0 });
  verifyOtp.mockResolvedValue({ error: null });
  updateUser.mockResolvedValue({ error: null });
  signOut.mockResolvedValue({ error: null });
});

it("checks the code, sets the new password and signs every device out", async () => {
  const response = await post({ ...reset, email: "  Vui1@Gmail.com ", code: " 123456 " });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true, signedOutEverywhere: true });
  expect(verifyOtp).toHaveBeenCalledWith({ email: "vui1@gmail.com", token: "123456", type: "recovery" });
  expect(updateUser).toHaveBeenCalledWith({ password: "a-better-one" });
  expect(signOut).toHaveBeenCalledWith({ scope: "global" });
  expect(verifyOtp.mock.invocationCallOrder[0]).toBeLessThan(updateUser.mock.invocationCallOrder[0]);
  expect(updateUser.mock.invocationCallOrder[0]).toBeLessThan(signOut.mock.invocationCallOrder[0]);
});

it("gives one message for a wrong or expired code and changes nothing", async () => {
  verifyOtp.mockResolvedValue({ error: { message: "Token has expired or is invalid", status: 403 } });
  const response = await post(reset);
  expect(response.status).toBe(400);
  expect((await response.json()).error).toBe("That code is incorrect or has expired");
  expect(updateUser).not.toHaveBeenCalled();
});

it("rejects a malformed code or a short password before any Supabase call", async () => {
  for (const bad of [{ code: "abc" }, { code: "12345" }, { newPassword: "short" }, { email: "nope" }]) expect((await post({ ...reset, ...bad })).status).toBe(400);
  expect(verifyOtp).not.toHaveBeenCalled();
});

it("limits tries per visitor and per address, so a six-digit code cannot be guessed", async () => {
  limit.mockReturnValueOnce({ ok: true, retryAfterSeconds: 0 }).mockReturnValueOnce({ ok: false, retryAfterSeconds: 60 });
  const response = await post(reset);
  expect(response.status).toBe(429);
  expect(limit.mock.calls.map((call) => call[0])).toEqual(["reset-password:ip", "reset-password-email:vui1@gmail.com"]);
  expect(verifyOtp).not.toHaveBeenCalled();
});

it("passes on Supabase's reason when it refuses the new password, and says the code is used up so the person asks for a new one", async () => {
  updateUser.mockResolvedValue({ error: { message: "New password should be different from the old password.", status: 422 } });
  const refused = await post(reset);
  expect(refused.status).toBe(400);
  const message = (await refused.json()).error as string;
  expect(message).toContain("New password should be different from the old password");
  expect(message).toMatch(/code .*used.*new one/i);
});

it("reports an outage as 503", async () => {
  verifyOtp.mockRejectedValue(new Error("fetch failed"));
  expect((await post(reset)).status).toBe(503);
});

it("still succeeds when signing the devices out fails, since the password is already changed, but says it did not sign them out", async () => {
  signOut.mockRejectedValue(new Error("network"));
  const response = await post(reset);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true, signedOutEverywhere: false });

  signOut.mockResolvedValue({ error: { message: "boom", status: 500 } });
  expect(await (await post(reset)).json()).toEqual({ success: true, signedOutEverywhere: false });
});

it("takes a code pasted with a space or a dash", async () => {
  expect((await post({ ...reset, code: "123 456" })).status).toBe(200);
  expect(verifyOtp).toHaveBeenLastCalledWith({ email: "vui1@gmail.com", token: "123456", type: "recovery" });
});
