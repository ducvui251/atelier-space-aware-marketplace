import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, checkout } = vi.hoisted(() => ({ auth: vi.fn(), checkout: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/commerce-checkout.client", () => ({ checkout }));
import { POST } from "./route";

beforeEach(() => { vi.resetAllMocks(); });
const address = { fullName: "Buyer", address: "1 Test", city: "Test", postalCode: "12345", country: "US", phone: "0901234567" };
const request = () => new NextRequest("http://localhost/api/checkout", { method: "POST", headers: { "idempotency-key": "fixture-key" }, body: JSON.stringify({ shippingAddress: address, method: "card", buyerId: "forged-owner" }) });

it("rejects unauthenticated and wrong-role callers before invoking commerce", async () => {
  auth.mockResolvedValue(null);
  expect((await POST(request())).status).toBe(401);
  for (const role of ["artist", "admin"]) {
    auth.mockResolvedValue({ id: "fixture", role });
    expect((await POST(request())).status).toBe(403);
  }
  expect(checkout).not.toHaveBeenCalled();
});

it("uses the authenticated buyer and forwards their trusted actor, ignoring a supplied owner", async () => {
  const buyer = { id: "11111111-1111-4111-8111-111111111111", role: "buyer" };
  auth.mockResolvedValue(buyer);
  checkout.mockResolvedValue({ orders: [] });
  expect((await POST(request())).status).toBe(201);
  expect(checkout).toHaveBeenCalledWith(buyer.id, { shippingAddress: address, method: "card" }, "fixture-key", buyer);
});
