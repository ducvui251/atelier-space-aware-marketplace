import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { sendCode, limit } = vi.hoisted(() => ({ sendCode: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createVerifier: () => ({ auth: { resetPasswordForEmail: sendCode } }) }));
vi.mock("@/lib/server/rate-limit", () => ({ rateLimit: limit, clientKey: (_request: unknown, scope: string) => `${scope}:ip` }));
import { POST } from "./route";

const post = (body: unknown) => POST(new NextRequest("http://localhost/api/auth/forgot-password", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.resetAllMocks();
  limit.mockReturnValue({ ok: true, retryAfterSeconds: 0 });
  sendCode.mockResolvedValue({ error: null });
});

it("asks Supabase to e-mail a code to the (trimmed, lower-cased) address", async () => {
  const response = await post({ email: "  Vui1@Gmail.com " });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true });
  expect(sendCode).toHaveBeenCalledWith("vui1@gmail.com");
});

it("answers the same whether or not the address belongs to an account", async () => {
  // Supabase itself reports success for an unknown address, so nothing here tells the two cases apart.
  const known = await (await post({ email: "known@example.org" })).json();
  const unknown = await (await post({ email: "nobody@example.org" })).json();
  expect(unknown).toEqual(known);
});

it("rejects something that is not an e-mail address before sending anything", async () => {
  expect((await post({ email: "nope" })).status).toBe(400);
  expect((await post({})).status).toBe(400);
  expect(sendCode).not.toHaveBeenCalled();
});

it("limits requests per visitor and per address, so nobody can flood an inbox", async () => {
  limit.mockReturnValueOnce({ ok: true, retryAfterSeconds: 0 }).mockReturnValueOnce({ ok: false, retryAfterSeconds: 120 });
  const response = await post({ email: "vui1@gmail.com" });
  expect(response.status).toBe(429);
  expect(limit.mock.calls.map((call) => call[0])).toEqual(["forgot-password:ip", "forgot-password-email:vui1@gmail.com"]);
  expect(sendCode).not.toHaveBeenCalled();
});

it("answers a Supabase 'too soon after the last e-mail' (429) exactly like success, so asking twice cannot tell an account from none", async () => {
  // Supabase refuses a second code within about a minute only for an address that has an account; an unknown address
  // always gets 200. If that 429 reached the caller, two quick requests would reveal who is registered.
  sendCode.mockResolvedValue({ error: { message: "email rate limit exceeded", status: 429 } });
  const tooSoon = await post({ email: "vui1@gmail.com" });
  sendCode.mockResolvedValue({ error: null });
  const fine = await post({ email: "nobody@example.org" });
  expect(tooSoon.status).toBe(fine.status);
  expect(await tooSoon.json()).toEqual(await fine.json());
});

it("reports a real outage as 503 (a server error from Supabase, or no answer at all)", async () => {
  sendCode.mockResolvedValue({ error: { message: "Error sending recovery email", status: 500 } });
  expect((await post({ email: "vui1@gmail.com" })).status).toBe(503);

  sendCode.mockRejectedValue(new Error("fetch failed"));
  expect((await post({ email: "vui1@gmail.com" })).status).toBe(503);
});

it("refuses an absurdly long address before it becomes a rate-limit key", async () => {
  expect((await post({ email: `${"a".repeat(300)}@example.com` })).status).toBe(400);
  expect(limit).not.toHaveBeenCalled();
});
