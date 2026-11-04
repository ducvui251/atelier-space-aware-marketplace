import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, find, setStatus, complain } = vi.hoisted(() => ({ auth: vi.fn(), find: vi.fn(), setStatus: vi.fn(), complain: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth, requireRole: (user: { role: string } | null, roles: string[]) => !user ? "Unauthorized" : roles.includes(user.role) ? null : "Forbidden" }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ findArtwork: find, setArtworkAiStatus: setStatus }));
vi.mock("@/lib/gateway/clients/admin.client", () => ({ createComplaint: complain }));
import { ServiceClientError } from "@/lib/gateway/http-client";
import { POST } from "./route";

const artist = { id: "auth-1", role: "artist", artistId: "owner" };
const detected = { artistId: "owner", aiDetectionStatus: "detected", aiScore: 0.93, aiModel: "Organika/sdxl-detector" };
const params = { params: Promise.resolve({ id: "art-1" }) };
const request = (body: unknown) => new NextRequest("http://localhost/api/artist/artworks/art-1/ai-dispute", { method: "POST", body: JSON.stringify(body) });
const good = { reason: "Oil on canvas, three weeks in my studio" };

beforeEach(() => { vi.resetAllMocks(); auth.mockResolvedValue(artist); find.mockResolvedValue(detected); complain.mockResolvedValue({ id: "c1" }); setStatus.mockResolvedValue({ aiDetectionStatus: "disputed" }); });

describe("POST /api/artist/artworks/[id]/ai-dispute", () => {
  it("needs a signed-in artist", async () => {
    auth.mockResolvedValue(null);
    expect((await POST(request(good), params)).status).toBe(401);
    auth.mockResolvedValue({ ...artist, role: "buyer" });
    expect((await POST(request(good), params)).status).toBe(403);
    expect(complain).not.toHaveBeenCalled();
  });

  it("asks for a real explanation and a web address for the proof", async () => {
    expect((await POST(request({ reason: "no" }), params)).status).toBe(400);
    expect((await POST(request({ ...good, evidenceUrl: "javascript:alert(1)" }), params)).status).toBe(400);
    expect(complain).not.toHaveBeenCalled();
  });

  it("only lets the owner dispute, and only a work the system detected", async () => {
    find.mockResolvedValue({ ...detected, artistId: "someone-else" });
    expect((await POST(request(good), params)).status).toBe(404);
    find.mockResolvedValue(null);
    expect((await POST(request(good), params)).status).toBe(404);
    for (const aiDetectionStatus of ["clean", "none", "disputed", "confirmed_ai", "cleared"]) {
      find.mockResolvedValue({ ...detected, aiDetectionStatus });
      expect((await POST(request(good), params)).status).toBe(409);
    }
    expect(complain).not.toHaveBeenCalled();
    expect(setStatus).not.toHaveBeenCalled();
  });

  it("files a dispute carrying the detector result, then marks the work disputed", async () => {
    const response = await POST(request({ ...good, evidenceUrl: "https://example.org/wip.jpg" }), params);
    expect(response.status).toBe(201);
    expect(complain).toHaveBeenCalledWith({ reporterId: "auth-1", artworkId: "art-1", reason: good.reason, evidenceUrl: "https://example.org/wip.jpg", kind: "ai_flag_dispute", aiScore: 0.93, aiModel: "Organika/sdxl-detector" });
    expect(setStatus).toHaveBeenCalledWith("art-1", { status: "disputed" });
  });

  it("says so when the work is already under review, and when the admin cannot be reached", async () => {
    setStatus.mockRejectedValue(new ServiceClientError("conflict", "artist-artwork", 409, "x"));
    expect((await POST(request(good), params)).status).toBe(409);
    complain.mockRejectedValue(new Error("down"));
    expect((await POST(request(good), params)).status).toBe(502);
  });
});
