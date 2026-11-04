import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { EXPLORE_MAX_IDS, ExploreFeaturedResponseSchema, ExploreQuerySchema, ExploreStatusSchema } from "./explore.ts";
import { ArtworkSearchQuerySchema } from "./v1.ts";

const ids = (n: number) => Array.from({ length: n }, () => randomUUID());

describe("ExploreQuerySchema", () => {
  it("parses a comma list and de-duplicates", () => {
    const [a, b] = ids(2);
    expect(ExploreQuerySchema.parse({ artworkIds: `${a},${b},${a}` })).toEqual({ artworkIds: [a, b] });
  });
  it("rejects an empty value", () => expect(ExploreQuerySchema.safeParse({ artworkIds: "" }).success).toBe(false));
  it("rejects a non-uuid", () => expect(ExploreQuerySchema.safeParse({ artworkIds: "nope" }).success).toBe(false));
  it("rejects 101 ids and accepts 100", () => {
    expect(EXPLORE_MAX_IDS).toBe(100);
    expect(ExploreQuerySchema.safeParse({ artworkIds: ids(101).join(",") }).success).toBe(false);
    expect(ExploreQuerySchema.safeParse({ artworkIds: ids(100).join(",") }).success).toBe(true);
  });
});

describe("ExploreStatusSchema", () => {
  it("accepts exhibition null and an exhibition object", () => {
    const artworkId = randomUUID();
    expect(ExploreStatusSchema.safeParse({ artworkId, exhibition: null }).success).toBe(true);
    expect(ExploreStatusSchema.safeParse({ artworkId, exhibition: { slug: "s", title: "T" } }).success).toBe(true);
  });
  it("has no enabled field", () => {
    const out = ExploreStatusSchema.parse({ artworkId: randomUUID(), enabled: true, exhibition: null });
    expect("enabled" in out).toBe(false);
  });
});

describe("ExploreFeaturedResponseSchema", () => {
  it("accepts uuids and rejects a non-uuid", () => {
    expect(ExploreFeaturedResponseSchema.safeParse({ artworkIds: ids(2) }).success).toBe(true);
    expect(ExploreFeaturedResponseSchema.safeParse({ artworkIds: ["nope"] }).success).toBe(false);
  });
});

describe("ArtworkSearchQuerySchema exploreFirst", () => {
  it('accepts "true" and rejects "false" and "1"', () => {
    expect(ArtworkSearchQuerySchema.safeParse({ exploreFirst: "true" }).success).toBe(true);
    expect(ArtworkSearchQuerySchema.safeParse({ exploreFirst: "false" }).success).toBe(false);
    expect(ArtworkSearchQuerySchema.safeParse({ exploreFirst: "1" }).success).toBe(false);
    expect(ArtworkSearchQuerySchema.safeParse({}).success).toBe(true);
  });
});

describe("ArtworkSearchQuerySchema inExhibition", () => {
  it('accepts "true" and rejects "false" and "1"', () => {
    expect(ArtworkSearchQuerySchema.safeParse({ inExhibition: "true" }).success).toBe(true);
    expect(ArtworkSearchQuerySchema.safeParse({ inExhibition: "false" }).success).toBe(false);
    expect(ArtworkSearchQuerySchema.safeParse({ inExhibition: "1" }).success).toBe(false);
  });
});

describe("ArtworkSearchQuerySchema kind", () => {
  it('accepts "human" and "ai" and rejects anything else', () => {
    expect(ArtworkSearchQuerySchema.safeParse({ kind: "human" }).success).toBe(true);
    expect(ArtworkSearchQuerySchema.safeParse({ kind: "ai" }).success).toBe(true);
    expect(ArtworkSearchQuerySchema.safeParse({ kind: "robot" }).success).toBe(false);
    expect(ArtworkSearchQuerySchema.safeParse({}).success).toBe(true);
  });
});
