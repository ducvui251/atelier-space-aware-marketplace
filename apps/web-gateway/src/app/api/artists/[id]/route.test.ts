import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { find } = vi.hoisted(() => ({ find: vi.fn() }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ findArtist: find }));
import { GET } from "./route";

const call = () => GET(new NextRequest("http://localhost/api/artists/a1"), { params: Promise.resolve({ id: "a1" }) });

beforeEach(() => vi.resetAllMocks());

it("keeps the public profile and drops what is private to the artist and the admin", async () => {
  find.mockResolvedValue({
    id: "a1", displayName: "Maria Wood", bio: "Painter", imageUrl: "/a.jpg", location: "Hue", nationality: "VN", verificationStatus: "verified", portfolioUrl: "https://example.org",
    verificationNote: "Broken link before", resubmissionMessage: "I fixed it", resubmittedAt: "2026-10-01", suspended: true, reviewedBy: "admin-id", reviewedAt: "2026-10-02",
    originPhone: "0123", originEmail: "me@example.org", originPostalCode: "10000", originCountry: "VN", originState: "TTH",
  });
  const body = await (await call()).json();
  expect(body).toMatchObject({ id: "a1", displayName: "Maria Wood", bio: "Painter", verificationStatus: "verified", portfolioUrl: "https://example.org" });
  for (const key of ["verificationNote", "resubmissionMessage", "resubmittedAt", "suspended", "reviewedBy", "reviewedAt", "originPhone", "originEmail", "originPostalCode", "originCountry", "originState"]) {
    expect(body, key).not.toHaveProperty(key);
  }
});

it("answers 404 for an unknown artist", async () => {
  find.mockResolvedValue(null);
  expect((await call()).status).toBe(404);
});
