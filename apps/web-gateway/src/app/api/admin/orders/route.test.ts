import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, orders, artworks } = vi.hoisted(() => ({ auth: vi.fn(), orders: vi.fn(), artworks: vi.fn() }));
vi.mock("@/lib/server/auth", async (original) => ({ ...(await original<typeof import("@/lib/server/auth")>()), getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/admin.client", () => ({ getAdminOrders: orders, getAdminArtworks: artworks }));
import { GET } from "./route";

const get = (qs = "") => GET(new NextRequest(`http://localhost/api/admin/orders${qs}`));

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ id: "a", role: "admin" });
  orders.mockResolvedValue({ items: [], total: 0 });
  artworks.mockResolvedValue({ items: [], total: 0 });
});

it("is admin only", async () => {
  auth.mockResolvedValue({ id: "a", role: "artist" });
  expect((await get()).status).toBe(403);
  expect(orders).not.toHaveBeenCalled();
});

it("passes status, dates and paging through without any artwork lookup when there is no search", async () => {
  await get("?status=paid&from=2026-10-01T00:00:00.000Z&page=2&limit=10");
  expect(orders).toHaveBeenCalledWith({ status: "paid", from: "2026-10-01T00:00:00.000Z", to: undefined, q: undefined, artworkIds: undefined, page: 2, limit: 10 });
  expect(artworks).not.toHaveBeenCalled();
});

it("a search text also matches orders for artworks whose title matches", async () => {
  artworks.mockResolvedValue({ items: [{ id: "w1" }, { id: "w2" }], total: 2 });
  await get("?q=%20autumn%20");
  expect(artworks).toHaveBeenCalledWith({ q: "autumn", page: 1, limit: 100 });
  expect(orders.mock.calls[0][0]).toMatchObject({ q: "autumn", artworkIds: ["w1", "w2"] });
});

it("still searches by order id and buyer when the artwork title lookup fails", async () => {
  artworks.mockRejectedValue(new Error("down"));
  const response = await get("?q=maria");
  expect(response.status).toBe(200);
  expect(orders.mock.calls[0][0]).toMatchObject({ q: "maria", artworkIds: [] });
});

it("ignores an over-long search text instead of passing it on", async () => {
  expect((await get(`?q=${"x".repeat(101)}`)).status).toBe(400);
  expect(orders).not.toHaveBeenCalled();
});
