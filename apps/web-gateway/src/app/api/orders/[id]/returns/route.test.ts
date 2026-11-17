import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ServiceClientError } from "@/lib/gateway/http-client";

const { auth, requestReturn } = vi.hoisted(() => ({ auth: vi.fn(), requestReturn: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/orders.client", () => ({ requestReturn }));
import { POST } from "./route";

const call = (body: unknown) => POST(new NextRequest("http://localhost/api/orders/o1/returns", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "o1" }) });
const buyer = { id: "buyer-1", role: "buyer" };

beforeEach(() => { vi.resetAllMocks(); });

it("is 401 when signed out and 403 for anyone who is not a buyer", async () => {
  auth.mockResolvedValue(null);
  expect((await call({ reason: "cracked" })).status).toBe(401);
  auth.mockResolvedValue({ id: "a1", role: "admin" });
  expect((await call({ reason: "cracked" })).status).toBe(403);
  expect(requestReturn).not.toHaveBeenCalled();
});

it("needs a reason", async () => {
  auth.mockResolvedValue(buyer);
  for (const body of [{}, { reason: "   " }, { reason: 4 }]) expect((await call(body)).status).toBe(400);
  expect(requestReturn).not.toHaveBeenCalled();
});

it("asks Commerce on behalf of the signed-in buyer only, with the trimmed reason", async () => {
  auth.mockResolvedValue(buyer);
  requestReturn.mockResolvedValue({ id: "o1", returnStatus: "requested" });
  const res = await call({ reason: "  arrived cracked ", buyerId: "someone-else" });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ id: "o1", returnStatus: "requested" });
  expect(requestReturn).toHaveBeenCalledWith("o1", "buyer-1", "arrived cracked", buyer);
});

it("passes Commerce's refusal (404 or 409) and its message on", async () => {
  auth.mockResolvedValue(buyer);
  requestReturn.mockRejectedValue(new ServiceClientError("The 7-day window for returning this order has closed", "commerce", 409, "c"));
  const res = await call({ reason: "late" });
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "The 7-day window for returning this order has closed" });
  requestReturn.mockRejectedValue(new ServiceClientError("Order not found", "commerce", 404, "c"));
  expect((await call({ reason: "x" })).status).toBe(404);
});

it("a Commerce outage is a 502 with a retry message, not its internals", async () => {
  auth.mockResolvedValue(buyer);
  requestReturn.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1"));
  const res = await call({ reason: "x" });
  expect(res.status).toBe(502);
  expect((await res.json()).error).toMatch(/try again/i);
});
