import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, remove } = vi.hoisted(() => ({ auth: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/server/auth", async (original) => ({ ...(await original<typeof import("@/lib/server/auth")>()), getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/admin.client", () => ({ getAdminArtwork: vi.fn(), deleteAdminArtwork: remove }));
import { ServiceClientError } from "@/lib/gateway/http-client";
import { DELETE } from "./route";

const admin = { id: "11111111-1111-4111-8111-111111111111", role: "admin" };
const call = () => DELETE(new NextRequest("http://localhost/api/admin/artworks/a1", { method: "DELETE" }), { params: Promise.resolve({ id: "a1" }) });

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue(admin);
  remove.mockResolvedValue({ deleted: true });
});

it("only an admin may delete", async () => {
  auth.mockResolvedValue(null);
  expect((await call()).status).toBe(401);
  auth.mockResolvedValue({ ...admin, role: "artist" });
  expect((await call()).status).toBe(403);
  expect(remove).not.toHaveBeenCalled();
});

it("deletes and answers 200", async () => {
  const response = await call();
  expect(response.status).toBe(200);
  expect(remove).toHaveBeenCalledWith("a1");
});

it("explains a refusal (orders / reservation) with the service's own message and status", async () => {
  remove.mockRejectedValue(new ServiceClientError("This artwork has orders, so it cannot be deleted. Reject it instead to take it off the site.", "admin", 409, "c1"));
  const response = await call();
  expect(response.status).toBe(409);
  expect((await response.json()).error).toContain("has orders");
});

it("answers 404 for an artwork that is already gone and 502 for an outage", async () => {
  remove.mockRejectedValue(new ServiceClientError("Artwork not found", "admin", 404, "c2"));
  expect((await call()).status).toBe(404);
  remove.mockRejectedValue(new Error("down"));
  expect((await call()).status).toBe(502);
});
