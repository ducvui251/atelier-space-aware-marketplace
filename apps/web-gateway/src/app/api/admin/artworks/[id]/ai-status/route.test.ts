import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, setStatus } = vi.hoisted(() => ({ auth: vi.fn(), setStatus: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth, requireRole: (user: { role: string } | null, roles: string[]) => !user ? "Unauthorized" : roles.includes(user.role) ? null : "Forbidden" }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ setArtworkAiStatus: setStatus }));
import { ServiceClientError } from "@/lib/gateway/http-client";
import { POST } from "./route";

const params = { params: Promise.resolve({ id: "art-1" }) };
const request = (body: unknown) => new NextRequest("http://localhost/api/admin/artworks/art-1/ai-status", { method: "POST", body: JSON.stringify(body) });

beforeEach(() => { vi.resetAllMocks(); auth.mockResolvedValue({ id: "admin-1", role: "admin" }); setStatus.mockResolvedValue({ aiDetectionStatus: "cleared" }); });

describe("POST /api/admin/artworks/[id]/ai-status", () => {
  it("is for admins only", async () => {
    auth.mockResolvedValue(null);
    expect((await POST(request({ status: "cleared" }), params)).status).toBe(401);
    auth.mockResolvedValue({ id: "u", role: "artist" });
    expect((await POST(request({ status: "cleared" }), params)).status).toBe(403);
    expect(setStatus).not.toHaveBeenCalled();
  });

  it("accepts only the rulings an admin may make here, never a dispute", async () => {
    for (const status of ["disputed", "detected", "none", "bogus"]) expect((await POST(request({ status }), params)).status).toBe(400);
    expect((await POST(request("not an object"), params)).status).toBe(400);
    expect(setStatus).not.toHaveBeenCalled();
  });

  it("records the ruling with the admin as reviewer", async () => {
    for (const status of ["confirmed_ai", "cleared", "clean"]) {
      expect((await POST(request({ status }), params)).status).toBe(200);
      expect(setStatus).toHaveBeenLastCalledWith("art-1", { status, reviewerId: "admin-1" });
    }
  });

  it("explains a missing work, a work not waiting for that ruling, and an outage", async () => {
    setStatus.mockRejectedValueOnce(new ServiceClientError("nf", "artist-artwork", 404, "x"));
    expect((await POST(request({ status: "cleared" }), params)).status).toBe(404);
    setStatus.mockRejectedValueOnce(new ServiceClientError("conflict", "artist-artwork", 409, "x"));
    expect((await POST(request({ status: "cleared" }), params)).status).toBe(409);
    setStatus.mockRejectedValueOnce(new Error("down"));
    expect((await POST(request({ status: "cleared" }), params)).status).toBe(502);
  });
});
