import { describe, expect, it } from "vitest";
import { exhibitionArtworksUrl } from "./exhibition-artworks";

describe("exhibitionArtworksUrl", () => {
  it("is the plain list for ordinary exhibitions", () => {
    expect(exhibitionArtworksUrl(undefined)).toBe("/api/exhibitions/artworks");
    expect(exhibitionArtworksUrl("regular")).toBe("/api/exhibitions/artworks");
  });
  it("asks for AI works for an AI exhibition", () => {
    expect(exhibitionArtworksUrl("ai")).toBe("/api/exhibitions/artworks?kind=ai");
  });
  it("keeps the other parameters, encoded", () => {
    expect(exhibitionArtworksUrl("ai", { q: "red fox", all: "1" })).toBe("/api/exhibitions/artworks?q=red+fox&all=1&kind=ai");
    expect(exhibitionArtworksUrl(undefined, { all: "1" })).toBe("/api/exhibitions/artworks?all=1");
  });
});
