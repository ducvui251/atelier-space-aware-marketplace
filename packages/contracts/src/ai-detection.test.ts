import { describe, expect, it } from "vitest";
import { decideAiDetection, isAiLabelled, isMadeWithAi } from "./ai-detection.ts";

describe("decideAiDetection", () => {
  it("trusts a declared AI work whose prompt matches", () => {
    expect(decideAiDetection({ creationMethod: "ai_generated", promptScore: 0.9 })).toBe("clean");
    expect(decideAiDetection({ creationMethod: "ai_generated" })).toBe("clean");
  });
  it("holds a declared AI work whose prompt does not describe it", () => {
    expect(decideAiDetection({ creationMethod: "ai_generated", promptScore: 0.1 })).toBe("prompt_mismatch");
  });
  it("detects a human-declared work by marker or score", () => {
    expect(decideAiDetection({ creationMethod: "human", metadataHit: true })).toBe("detected");
    expect(decideAiDetection({ creationMethod: "human", score: 0.95 })).toBe("detected");
    expect(decideAiDetection({ creationMethod: "ai_assisted", score: 0.8 })).toBe("detected");
  });
  it("uses 50 percent as the inclusive default threshold", () => {
    expect(decideAiDetection({ creationMethod: "human", score: 0.5 })).toBe("detected");
    expect(decideAiDetection({ creationMethod: "human", score: 0.499 })).toBe("clean");
  });
  it("leaves a low-scoring human work clean, and an unscanned one unset", () => {
    expect(decideAiDetection({ creationMethod: "human", score: 0.2 })).toBe("clean");
    expect(decideAiDetection({ creationMethod: "human" })).toBe("none");
  });
  it("honours custom thresholds", () => {
    expect(decideAiDetection({ creationMethod: "human", score: 0.6, threshold: 0.5 })).toBe("detected");
  });
});

describe("isAiLabelled", () => {
  it("labels declared, marked, detected and confirmed works", () => {
    expect(isAiLabelled({ creationMethod: "ai_generated" })).toBe(true);
    expect(isAiLabelled({ creationMethod: "human", aiMetadataHit: true })).toBe(true);
    for (const aiDetectionStatus of ["detected", "disputed", "confirmed_ai"] as const) expect(isAiLabelled({ aiDetectionStatus })).toBe(true);
  });
  it("never labels a clean, unscanned, mismatched-human or cleared work", () => {
    expect(isAiLabelled({})).toBe(false);
    expect(isAiLabelled({ aiDetectionStatus: "clean" })).toBe(false);
    expect(isAiLabelled({ creationMethod: "ai_generated", aiDetectionStatus: "cleared" })).toBe(false);
    expect(isAiLabelled({ aiMetadataHit: true, aiDetectionStatus: "cleared" })).toBe(false);
  });
});

describe("isMadeWithAi", () => {
  it("is every AI-labelled work plus the ones declared AI-assisted", () => {
    expect(isMadeWithAi({ creationMethod: "ai_generated" })).toBe(true);
    expect(isMadeWithAi({ creationMethod: "ai_assisted" })).toBe(true);
    expect(isMadeWithAi({ creationMethod: "human", aiDetectionStatus: "detected" })).toBe(true);
  });
  it("leaves human and cleared-human works as Original works", () => {
    expect(isMadeWithAi({})).toBe(false);
    expect(isMadeWithAi({ creationMethod: "human", aiDetectionStatus: "clean" })).toBe(false);
    expect(isMadeWithAi({ creationMethod: "human", aiMetadataHit: true, aiDetectionStatus: "cleared" })).toBe(false);
  });
});
