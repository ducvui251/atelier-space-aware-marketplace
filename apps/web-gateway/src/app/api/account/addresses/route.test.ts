import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, request } = vi.hoisted(() => ({ auth: vi.fn(), request: vi.fn() }));
vi.mock("@/lib/server/auth", async (original) => ({ ...(await original<typeof import("@/lib/server/auth")>()), getAuthUser: auth }));
vi.mock("@/lib/gateway/http-client", async (original) => ({ ...(await original<typeof import("@/lib/gateway/http-client")>()), requestService: request }));
vi.mock("@atelier/config/principal", () => ({ signPrincipal: () => "signed" }));
import { ServiceClientError } from "@/lib/gateway/http-client";
import { GET, POST } from "./route";
import { DELETE, PATCH } from "./[id]/route";

const address = { fullName: "Vu Duck", phone: "0901234567", address: "1 Main St", city: "Hue", postalCode: "49000", country: "vn" };
const json = (method: string, body?: unknown) => new NextRequest("http://localhost/api/account/addresses", { method, body: body === undefined ? undefined : JSON.stringify(body) });
const params = { params: Promise.resolve({ id: "a1" }) };

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ id: "11111111-1111-4111-8111-111111111111", role: "buyer" });
  request.mockResolvedValue({ items: [] });
});

it("every call needs a signed-in user", async () => {
  auth.mockResolvedValue(null);
  expect((await GET(json("GET"))).status).toBe(401);
  expect((await POST(json("POST", address))).status).toBe(401);
  expect((await PATCH(json("PATCH", { city: "x" }), params)).status).toBe(401);
  expect((await DELETE(json("DELETE"), params)).status).toBe(401);
  expect(request).not.toHaveBeenCalled();
});

it("lists the caller's addresses through the signed principal", async () => {
  request.mockResolvedValue({ items: [{ id: "a1" }] });
  const response = await GET(json("GET"));
  expect(response.status).toBe(200);
  expect((await response.json()).items).toHaveLength(1);
  expect(request.mock.calls[0][1]).toBe("/v1/account/me/addresses");
  expect(request.mock.calls[0][2]).toMatchObject({ headers: { "x-principal": "signed" } });
});

it("rejects an incomplete address before calling the service and passes a complete one on, country upper-cased", async () => {
  expect((await POST(json("POST", { ...address, city: "" }))).status).toBe(400);
  expect((await POST(json("POST", { ...address, country: "VNM" }))).status).toBe(400);
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValue({ address: { id: "a1" } });
  const response = await POST(json("POST", address));
  expect(response.status).toBe(201);
  expect(request.mock.calls[0][2].body.country).toBe("VN");
});

it("explains the limit and an unknown address with the service's own message", async () => {
  request.mockRejectedValue(new ServiceClientError("You can save up to 10 addresses. Delete one first.", "account", 409, "c"));
  const full = await POST(json("POST", address));
  expect(full.status).toBe(409);
  expect((await full.json()).error).toContain("up to 10");
  request.mockRejectedValue(new ServiceClientError("Address not found", "account", 404, "c"));
  expect((await DELETE(json("DELETE"), params)).status).toBe(404);
  expect((await PATCH(json("PATCH", { city: "Da Nang" }), params)).status).toBe(404);
});

it("changes and deletes through the service, and refuses an empty change", async () => {
  expect((await PATCH(json("PATCH", {}), params)).status).toBe(400);
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValue({ address: { id: "a1" } });
  expect((await PATCH(json("PATCH", { isDefault: true }), params)).status).toBe(200);
  expect(request.mock.calls[0][1]).toBe("/v1/account/me/addresses/a1");
  request.mockResolvedValue({ ok: true });
  expect((await DELETE(json("DELETE"), params)).status).toBe(200);
});

it("an outage is a clear 502", async () => {
  request.mockRejectedValue(new Error("down"));
  const response = await GET(json("GET"));
  expect(response.status).toBe(502);
  expect((await response.json()).error).toBe("Couldn't reach your saved addresses right now. Please try again.");
});
