import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, byReporter } = vi.hoisted(() => ({ auth: vi.fn(), byReporter: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/admin.client", () => ({ getComplaintsByReporter: byReporter }));
import { GET } from "./route";

beforeEach(() => { vi.resetAllMocks(); });

it("is 401 when signed out", async () => {
  auth.mockResolvedValue(null);
  expect((await GET(new NextRequest("http://localhost/api/complaints/mine"))).status).toBe(401);
  expect(byReporter).not.toHaveBeenCalled();
});

it("only ever asks for the signed-in user's own complaints", async () => {
  auth.mockResolvedValue({ id: "me", role: "buyer" });
  byReporter.mockResolvedValue({ items: [{ id: "c1" }] });
  const res = await GET(new NextRequest("http://localhost/api/complaints/mine?reporterId=someone-else"));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ items: [{ id: "c1" }] });
  expect(byReporter).toHaveBeenCalledWith("me");
});
