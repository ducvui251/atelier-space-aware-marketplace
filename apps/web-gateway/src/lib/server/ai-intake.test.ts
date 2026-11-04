import { describe, expect, it, vi } from "vitest";
import { applyAiIntake } from "./ai-intake";

const IMAGE = "https://x.supabase.co/storage/v1/object/public/artwork-images/artist-1/a.png";
const claim = { imageUrl: IMAGE, aiMetadataHit: true, aiScore: 0.91, aiModel: "Organika/sdxl-detector" };
const image = { bytes: new Uint8Array([1, 2, 3]), mime: "image/png" };

function deps(overrides: Record<string, unknown> = {}) {
  return {
    verify: vi.fn((token: unknown) => (token === "good" ? claim : null)),
    match: vi.fn(async () => 0.2),
    fetchImage: vi.fn(async () => image),
    ...overrides,
  };
}

describe("applyAiIntake", () => {
  it("drops detector fields a browser tries to send", async () => {
    const result = await applyAiIntake({ imageUrl: IMAGE, aiScore: 0, aiMetadataHit: false, aiModel: "fake", aiPromptScore: 1, title: "x" }, {}, deps());
    expect(result).toEqual({ imageUrl: IMAGE, title: "x" });
  });

  it("takes the real detector results from a valid token issued for the same image", async () => {
    const result = await applyAiIntake({ imageUrl: IMAGE, aiScore: 0, detectionToken: "good" }, {}, deps());
    expect(result).toMatchObject({ aiMetadataHit: true, aiScore: 0.91, aiModel: "Organika/sdxl-detector" });
    expect(result).not.toHaveProperty("detectionToken");
  });

  it("ignores a token issued for a different image", async () => {
    const result = await applyAiIntake({ imageUrl: "https://x.supabase.co/other.png", detectionToken: "good" }, {}, deps());
    expect(result).not.toHaveProperty("aiScore");
  });

  it("ignores a forged or missing token", async () => {
    const result = await applyAiIntake({ imageUrl: IMAGE, detectionToken: "forged" }, {}, deps());
    expect(result).not.toHaveProperty("aiMetadataHit");
  });

  it("scores the prompt of a new AI-generated work and never fetches an unvouched URL", async () => {
    const d = deps();
    const scored = await applyAiIntake({ imageUrl: IMAGE, creationMethod: "ai_generated", aiPrompt: "a red fox", detectionToken: "good" }, {}, d);
    expect(scored.aiPromptScore).toBe(0.2);
    expect(d.fetchImage).toHaveBeenCalledWith(IMAGE);

    const d2 = deps();
    const unvouched = await applyAiIntake({ imageUrl: "https://evil.example/x.png", creationMethod: "ai_generated", aiPrompt: "a red fox" }, {}, d2);
    expect(unvouched).not.toHaveProperty("aiPromptScore");
    expect(d2.fetchImage).not.toHaveBeenCalled();
  });

  it("re-checks a rewritten prompt against the stored image, but leaves an unrelated edit alone", async () => {
    const d = deps();
    const rewritten = await applyAiIntake({ aiPrompt: "a blue whale" }, { trustedImageUrl: IMAGE, existingMethod: "ai_generated" }, d);
    expect(rewritten.aiPromptScore).toBe(0.2);
    expect(d.fetchImage).toHaveBeenCalledWith(IMAGE);

    const d2 = deps();
    const untouched = await applyAiIntake({ title: "New title" }, { trustedImageUrl: IMAGE, existingMethod: "ai_generated", existingPrompt: "a red fox" }, d2);
    expect(untouched).not.toHaveProperty("aiPromptScore");
    expect(d2.fetchImage).not.toHaveBeenCalled();
  });

  it("leaves the prompt unchecked when the image or the checker is unavailable", async () => {
    const noImage = await applyAiIntake({ imageUrl: IMAGE, creationMethod: "ai_generated", aiPrompt: "a fox", detectionToken: "good" }, {}, deps({ fetchImage: vi.fn(async () => null) }));
    expect(noImage).not.toHaveProperty("aiPromptScore");
    const noChecker = await applyAiIntake({ imageUrl: IMAGE, creationMethod: "ai_generated", aiPrompt: "a fox", detectionToken: "good" }, {}, deps({ match: vi.fn(async () => null) }));
    expect(noChecker).not.toHaveProperty("aiPromptScore");
  });

  it("does not score human works", async () => {
    const d = deps();
    await applyAiIntake({ imageUrl: IMAGE, creationMethod: "human", aiPrompt: "x", detectionToken: "good" }, {}, d);
    expect(d.match).not.toHaveBeenCalled();
  });
});
