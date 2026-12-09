import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, createComplaint, listOrders } = vi.hoisted(() => ({ auth: vi.fn(), createComplaint: vi.fn(), listOrders: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/admin.client", () => ({ createComplaint }));
vi.mock("@/lib/gateway/clients/orders.client", () => ({ listOrders }));
import { POST } from "./route";

const call = (id: string) => POST(new NextRequest(`http://localhost/api/orders/${id}/complaints`, { method: "POST", body: JSON.stringify({ reason: "damaged" }) }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ id: "buyer-1", role: "buyer" });
  listOrders.mockResolvedValue({ items: [{ id: "mine" }], total: 1 });
});

it("files a report on the signed-in user's own order", async () => {
  createComplaint.mockResolvedValue({ id: "c1" });
  expect((await call("mine")).status).toBe(201);
  expect(listOrders).toHaveBeenCalledWith("buyer-1");
  expect(createComplaint).toHaveBeenCalledWith(expect.objectContaining({ reporterId: "buyer-1", orderId: "mine" }));
});

it("is 404 and files nothing for someone else's order", async () => {
  expect((await call("theirs")).status).toBe(404);
  expect(createComplaint).not.toHaveBeenCalled();
});

it("files nothing when ownership cannot be checked", async () => {
  listOrders.mockRejectedValue(new Error("commerce down"));
  expect((await call("mine")).status).toBe(409);
  expect(createComplaint).not.toHaveBeenCalled();
});
