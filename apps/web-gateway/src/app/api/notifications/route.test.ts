import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, list } = vi.hoisted(() => ({ auth: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/recommendation.client", () => ({ listUserNotifications: list, getAccountNames: vi.fn() }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ findArtwork: vi.fn() }));
import { GET } from "./route";

beforeEach(() => { vi.resetAllMocks(); auth.mockResolvedValue({ id: "u1", role: "buyer" }); });
const notice = (data: Record<string, unknown>) => ({ id: "n1", type: "complaint_resolved", data, readAt: null, createdAt: "2026-10-21T00:00:00Z" });
const first = async () => (await (await GET(new NextRequest("http://localhost/api/notifications"))).json()).items[0];

it("a complaint notice about an order links to /orders and carries the note", async () => {
  list.mockResolvedValue({ items: [notice({ status: "rejected", orderId: "o1", note: "No damage seen" })] });
  expect(await first()).toMatchObject({ title: "Your report was rejected", body: "No damage seen", link: "/orders" });
});

it("a complaint notice without an order has no link of its own", async () => {
  list.mockResolvedValue({ items: [notice({ status: "resolved", orderId: null })] });
  const item = await first();
  expect(item.title).toBe("Your report was resolved");
  expect(item.link).toBeUndefined();
});
