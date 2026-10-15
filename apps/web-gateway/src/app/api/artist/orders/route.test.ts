import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const { auth, list } = vi.hoisted(() => ({ auth: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth, requireRole: (user: { role: string } | null) => user?.role === "artist" ? null : "Forbidden" }));
vi.mock("@/lib/gateway/clients/orders.client", () => ({ listArtistOrders: list }));
import { GET } from "./route";
beforeEach(() => { vi.resetAllMocks(); });
const request = () => new NextRequest("http://localhost/api/artist/orders?paymentFilter=received&artistId=forged");

it("rejects missing mappings instead of querying orders for an empty artist", async () => {
  auth.mockResolvedValue({ role: "artist" });
  expect((await GET(request())).status).toBe(403);
  expect(list).not.toHaveBeenCalled();
});

it("preserves payment filters and reports a dependency outage as 503", async () => {
  auth.mockResolvedValue({ role: "artist", artistId: "owned-artist" });
  list.mockResolvedValue([]);
  expect((await GET(request())).status).toBe(200);
  expect(list).toHaveBeenCalledWith("owned-artist", "received");
  list.mockRejectedValue(new Error("internal error must not leak"));
  const response = await GET(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "Artist orders are temporarily unavailable. Please try again." });
});
