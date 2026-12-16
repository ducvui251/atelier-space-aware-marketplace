import { describe, expect, it } from "vitest";
import { AI_EXHIBITION_THEME, aiExhibitionCreateError, artworkFitsExhibitionKind } from "./ai-exhibition.ts";

describe("aiExhibitionCreateError", () => {
  it("allows ordinary exhibitions as before", () => {
    expect(aiExhibitionCreateError({ creatorType: "artist" })).toBeNull();
    expect(aiExhibitionCreateError({ type: "public", creatorType: "admin", contentKind: "regular", fillMode: "manual" })).toBeNull();
  });
  it("only lets AI exhibitions be filled automatically or by open call", () => {
    expect(aiExhibitionCreateError({ creatorType: "admin", fillMode: "auto" })).toMatch(/Only AI exhibitions/);
    expect(aiExhibitionCreateError({ type: "public", creatorType: "admin", contentKind: "ai", fillMode: "auto" })).toBeNull();
    expect(aiExhibitionCreateError({ type: "public", creatorType: "admin", contentKind: "ai", fillMode: "open_call" })).toBeNull();
    expect(aiExhibitionCreateError({ type: "public", creatorType: "artist", contentKind: "ai", fillMode: "open_call" })).toBeNull();
    expect(aiExhibitionCreateError({ type: "public", creatorType: "artist", contentKind: "ai", fillMode: "auto" })).toMatch(/Only an admin.*automatic/);
  });
  it("enforces the fill modes for curated, themed group, and invite-only exhibitions", () => {
    expect(aiExhibitionCreateError({ type: "individual", creatorType: "artist", contentKind: "ai", fillMode: "manual" })).toBeNull();
    expect(aiExhibitionCreateError({ type: "individual", creatorType: "artist", contentKind: "ai", fillMode: "auto" })).toMatch(/by hand/);
    expect(aiExhibitionCreateError({ type: "public", creatorType: "admin", contentKind: "ai", fillMode: "manual" })).toMatch(/automatically or by open call/);
    expect(aiExhibitionCreateError({ type: "private", creatorType: "artist", contentKind: "ai", fillMode: "manual" })).toBeNull();
    expect(aiExhibitionCreateError({ type: "private", creatorType: "artist", contentKind: "ai", fillMode: "open_call" })).toMatch(/invite-only/);
  });
  it("has a fixed theme", () => {
    expect(AI_EXHIBITION_THEME).toBe("AI-generated");
  });
});

describe("artworkFitsExhibitionKind", () => {
  const human = { creationMethod: "human" as const, aiDetectionStatus: "clean" as const };
  const ai = { creationMethod: "ai_generated" as const, aiDetectionStatus: "clean" as const };
  it("keeps AI works out of regular rooms and human works out of AI rooms", () => {
    expect(artworkFitsExhibitionKind(human, "regular")).toBe(true);
    expect(artworkFitsExhibitionKind(ai, "regular")).toBe(false);
    expect(artworkFitsExhibitionKind(ai, "ai")).toBe(true);
    expect(artworkFitsExhibitionKind(human, "ai")).toBe(false);
  });
  it("treats a detected work as AI until it is cleared", () => {
    expect(artworkFitsExhibitionKind({ creationMethod: "human", aiDetectionStatus: "detected" }, "ai")).toBe(true);
    expect(artworkFitsExhibitionKind({ creationMethod: "human", aiDetectionStatus: "cleared" }, "ai")).toBe(false);
    expect(artworkFitsExhibitionKind({ creationMethod: "human", aiDetectionStatus: "cleared" }, "regular")).toBe(true);
  });
  it("never hangs a work held for a prompt mismatch", () => {
    expect(artworkFitsExhibitionKind({ creationMethod: "ai_generated", aiDetectionStatus: "prompt_mismatch" }, "ai")).toBe(false);
    expect(artworkFitsExhibitionKind({ creationMethod: "ai_generated", aiDetectionStatus: "prompt_mismatch" }, "regular")).toBe(false);
  });
  it("defaults to a regular room", () => {
    expect(artworkFitsExhibitionKind(human)).toBe(true);
  });
});
