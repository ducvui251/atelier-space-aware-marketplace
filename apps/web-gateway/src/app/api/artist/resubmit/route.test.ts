import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, update, resubmit, find } = vi.hoisted(() => ({ auth: vi.fn(), update: vi.fn(), resubmit: vi.fn(), find: vi.fn() }));
vi.mock("@/lib/server/auth", async (original) => ({ ...(await original<typeof import("@/lib/server/auth")>()), getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ updateArtistProfile: update, resubmitArtist: resubmit, findArtist: find }));
import { ServiceClientError } from "@/lib/gateway/http-client";
import { POST } from "./route";

const artist = { id: "11111111-1111-4111-8111-111111111111", role: "artist", artistId: "22222222-2222-4222-8222-222222222222" };
const post = (body: unknown) => POST(new NextRequest("http://localhost/api/artist/resubmit", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue(artist);
  update.mockResolvedValue({});
  find.mockResolvedValue({ verificationStatus: "rejected" });
  resubmit.mockResolvedValue({ id: artist.artistId, verificationStatus: "pending" });
});

it("refuses anonymous callers, customers and an artist account without a profile", async () => {
  auth.mockResolvedValue(null);
  expect((await post({ message: "hi" })).status).toBe(401);
  auth.mockResolvedValue({ ...artist, role: "buyer" });
  expect((await post({ message: "hi" })).status).toBe(403);
  auth.mockResolvedValue({ ...artist, artistId: undefined });
  expect((await post({ message: "hi" })).status).toBe(403);
  expect(update).not.toHaveBeenCalled();
  expect(resubmit).not.toHaveBeenCalled();
});

it("rejects a blank or over-long message before calling any service", async () => {
  expect((await post({ message: "   " })).status).toBe(400);
  expect((await post({ message: "x".repeat(1001) })).status).toBe(400);
  expect((await post({})).status).toBe(400);
  expect(update).not.toHaveBeenCalled();
  expect(resubmit).not.toHaveBeenCalled();
});

it("saves the changed profile fields first, then resubmits with the trimmed message", async () => {
  const response = await post({ message: "  fixed it  ", bio: "New bio", portfolioUrl: "https://example.org" });
  expect(response.status).toBe(200);
  expect(update.mock.calls[0][0]).toBe(artist.artistId);
  expect(update.mock.calls[0][1]).toEqual({ bio: "New bio", portfolioUrl: "https://example.org" });
  expect(resubmit.mock.calls[0].slice(0, 2)).toEqual([artist.artistId, "fixed it"]);
  expect(update.mock.invocationCallOrder[0]).toBeLessThan(resubmit.mock.invocationCallOrder[0]);
});

it("skips the profile update when no profile field was sent", async () => {
  expect((await post({ message: "please look again" })).status).toBe(200);
  expect(update).not.toHaveBeenCalled();
});

it("passes a profile validation error on and does not resubmit", async () => {
  update.mockRejectedValue(new ServiceClientError("portfolioUrl must be a valid URL", "artist-artwork", 400, "c1"));
  const response = await post({ message: "hi", portfolioUrl: "nope" });
  expect(response.status).toBe(400);
  expect((await response.json()).error).toBe("portfolioUrl must be a valid URL");
  expect(resubmit).not.toHaveBeenCalled();
});

it("answers 409 with a clear message when the profile is not rejected", async () => {
  resubmit.mockRejectedValue(new ServiceClientError("Only a rejected profile can be resubmitted", "artist-artwork", 409, "c2"));
  const response = await post({ message: "hi" });
  expect(response.status).toBe(409);
  expect((await response.json()).error).toBe("Only a rejected profile can be resubmitted");
});

it("turns an upstream outage into a clear 502", async () => {
  resubmit.mockRejectedValue(new Error("fetch failed"));
  const response = await post({ message: "hi" });
  expect(response.status).toBe(502);
  expect((await response.json()).error).toBe("Couldn't send your profile for review right now. Please try again.");
});

it("does not touch the profile of an artist who is not rejected (nothing is saved, then refused)", async () => {
  for (const verificationStatus of ["verified", "pending"]) {
    find.mockResolvedValue({ verificationStatus });
    const response = await post({ message: "hi", bio: "sneaky edit" });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("Only a rejected profile can be resubmitted");
  }
  expect(update).not.toHaveBeenCalled();
  expect(resubmit).not.toHaveBeenCalled();
});
