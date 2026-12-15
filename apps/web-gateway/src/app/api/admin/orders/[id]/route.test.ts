import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, remove, cancel, address } = vi.hoisted(() => ({ auth: vi.fn(), remove: vi.fn(), cancel: vi.fn(), address: vi.fn() }));
vi.mock("@/lib/server/auth", async (original) => ({ ...(await original<typeof import("@/lib/server/auth")>()), getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/admin.client", () => ({ deleteAdminOrder: remove, cancelAdminOrder: cancel, updateAdminOrderAddress: address }));
import { ServiceClientError } from "@/lib/gateway/http-client";
import { DELETE, PATCH } from "./route";
import { POST as CANCEL } from "./cancel/route";

const params = { params: Promise.resolve({ id: "o1" }) };
const del = () => DELETE(new NextRequest("http://localhost/api/admin/orders/o1", { method: "DELETE" }), params);
const cancelCall = () => CANCEL(new NextRequest("http://localhost/api/admin/orders/o1/cancel", { method: "POST" }), params);
const patch = (body: unknown) => PATCH(new NextRequest("http://localhost/api/admin/orders/o1", { method: "PATCH", body: JSON.stringify(body) }), params);
const addr = { fullName: "Buyer", address: "1 Main St", city: "Hue", phone: "0901234567", postalCode: "10000", country: "vn" };

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ id: "a", role: "admin" });
  remove.mockResolvedValue({ ok: true });
  cancel.mockResolvedValue({ ok: true });
  address.mockResolvedValue({ ok: true });
});

it("every action is admin only", async () => {
  auth.mockResolvedValue({ id: "a", role: "buyer" });
  expect((await del()).status).toBe(403);
  expect((await cancelCall()).status).toBe(403);
  expect((await patch({ shippingAddress: addr })).status).toBe(403);
  auth.mockResolvedValue(null);
  expect((await del()).status).toBe(401);
  expect(remove).not.toHaveBeenCalled();
  expect(cancel).not.toHaveBeenCalled();
  expect(address).not.toHaveBeenCalled();
});

it("delete and cancel answer 200", async () => {
  expect((await del()).status).toBe(200);
  expect(remove).toHaveBeenCalledWith("o1");
  expect((await cancelCall()).status).toBe(200);
  expect(cancel).toHaveBeenCalledWith("o1");
});

it("a refusal (paid, still payable, shipped) keeps the service's own reason and 409", async () => {
  remove.mockRejectedValue(new ServiceClientError("This order was paid, so it cannot be cancelled or deleted.", "admin", 409, "c"));
  const response = await del();
  expect(response.status).toBe(409);
  expect((await response.json()).error).toContain("was paid");
  cancel.mockRejectedValue(new ServiceClientError("Order not found", "admin", 404, "c"));
  expect((await cancelCall()).status).toBe(404);
});

it("an outage is a clear 502", async () => {
  remove.mockRejectedValue(new Error("down"));
  expect((await del()).status).toBe(502);
});

it("the address needs every required field and is passed on with the country upper-cased by the schema", async () => {
  expect((await patch({ shippingAddress: { ...addr, city: "" } })).status).toBe(400);
  expect((await patch({})).status).toBe(400);
  expect(address).not.toHaveBeenCalled();
  expect((await patch({ shippingAddress: addr })).status).toBe(200);
  expect(address.mock.calls[0][0]).toBe("o1");
  expect(address.mock.calls[0][1].shippingAddress.country).toBe("VN");
});
