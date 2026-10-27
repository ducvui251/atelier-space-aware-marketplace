import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, detail } = vi.hoisted(() => ({ auth: vi.fn(), detail: vi.fn() }));
vi.mock("@/lib/server/auth", async (original) => ({ ...(await original<typeof import("@/lib/server/auth")>()), getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/admin.client", () => ({ getComplaintDetail: detail }));
import { ServiceClientError } from "@/lib/gateway/http-client";
import { GET } from "./route";

const call = () => GET(new NextRequest("http://localhost/api/admin/complaints/c1"), { params: Promise.resolve({ id: "c1" }) });

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ id: "a", role: "admin" });
  detail.mockResolvedValue({ complaint: { id: "c1" } });
});

it("is admin only", async () => {
  auth.mockResolvedValue(null);
  expect((await call()).status).toBe(401);
  auth.mockResolvedValue({ id: "a", role: "buyer" });
  expect((await call()).status).toBe(403);
  expect(detail).not.toHaveBeenCalled();
});

it("returns the aggregated complaint", async () => {
  const response = await call();
  expect(response.status).toBe(200);
  expect((await response.json()).complaint.id).toBe("c1");
});

it("answers 404 for an unknown complaint and 502 for an outage", async () => {
  detail.mockRejectedValue(new ServiceClientError("Complaint not found", "admin", 404, "c"));
  expect((await call()).status).toBe(404);
  detail.mockRejectedValue(new Error("down"));
  expect((await call()).status).toBe(502);
});
