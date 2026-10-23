import { expect, it } from "vitest";
import { ArtistArtworkListQuerySchema } from "./v1";
import { ArtistProfileUpdatedPayloadSchema, DomainEventTypeSchema } from "./events";
const id = "11111111-1111-4111-8111-111111111111";

it("keeps unpaged internal reads and validates bounded artist queries", () => {
  expect(ArtistArtworkListQuerySchema.parse({ artistId: id })).toEqual({ artistId: id });
  expect(ArtistArtworkListQuerySchema.parse({ artistId: id, page: "2", limit: "24", q: " Blue " })).toEqual({ artistId: id, page: 2, limit: 24, q: "Blue" });
  for (const query of [{ page: 0 }, { page: "NaN" }, { page: 1.5 }, { limit: 61 }, { artistId: "forged" }]) {
    expect(ArtistArtworkListQuerySchema.safeParse({ artistId: id, ...query }).success).toBe(false);
  }
});

it("accepts a verification status filter and nothing else", () => {
  for (const status of ["pending", "verified", "rejected"]) {
    expect(ArtistArtworkListQuerySchema.parse({ artistId: id, status })).toEqual({ artistId: id, status });
  }
  for (const status of ["all", "approved", "", "VERIFIED"]) {
    expect(ArtistArtworkListQuerySchema.safeParse({ artistId: id, status }).success).toBe(false);
  }
});

it("accepts versioned artist profile events without dropping artwork resubmissions", () => {
  expect(DomainEventTypeSchema.parse("ArtistProfileUpdated")).toBe("ArtistProfileUpdated");
  expect(DomainEventTypeSchema.parse("ArtworkResubmitted")).toBe("ArtworkResubmitted");
  expect(ArtistProfileUpdatedPayloadSchema.safeParse({ artistId: id, userId: id, displayName: "Artist", profileVersion: "2026-10-15T00:00:00.000Z" }).success).toBe(true);
});
