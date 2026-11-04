import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AiReviewView, hasAiReview } from "./AiReviewSection";

beforeEach(() => vi.stubGlobal("React", React));

type ReviewArtwork = React.ComponentProps<typeof AiReviewView>["artwork"];
const detected: ReviewArtwork = { id: "a1", creationMethod: "human", aiMetadataHit: false, aiScore: 0.91, aiModel: "Organika/sdxl-detector", aiDetectionStatus: "detected" };
const noop = () => {};
const view = (artwork: ReviewArtwork = detected, over: { busy?: boolean; error?: string | null } = {}) => renderToStaticMarkup(<AiReviewView artwork={artwork} busy={over.busy ?? false} error={over.error ?? null} onDecide={noop} />);

describe("hasAiReview", () => {
  it("is for AI-labelled works and works held for a prompt mismatch, and nothing else", () => {
    expect(hasAiReview({ creationMethod: "human", aiDetectionStatus: "clean" })).toBe(false);
    expect(hasAiReview({ creationMethod: "human", aiDetectionStatus: "cleared" })).toBe(false);
    expect(hasAiReview(detected)).toBe(true);
    expect(hasAiReview({ creationMethod: "ai_generated", aiDetectionStatus: "clean" })).toBe(true);
    expect(hasAiReview({ creationMethod: "ai_generated", aiDetectionStatus: "prompt_mismatch" })).toBe(true);
  });
});

describe("AiReviewView", () => {
  it("shows what the system found for a detected work and offers the two rulings", () => {
    const html = view();
    for (const text of ["AI check", "91% likely AI-generated (Organika/sdxl-detector)", "None found", "Confirm AI", "Clear: made by hand", "unreliable on paintings"]) expect(html).toContain(text);
    expect(html).not.toContain("Prompt is fine");
  });

  it("holds a prompt mismatch until the admin accepts the prompt, and shows tool, prompt and match", () => {
    const html = view({ ...detected, creationMethod: "ai_generated", aiDetectionStatus: "prompt_mismatch", aiTool: "ChatGPT", aiPrompt: "a red fox <b>at dawn</b>", aiPromptScore: 0.31 });
    for (const text of ["Prompt is fine", "Nothing hangs until you decide", "ChatGPT", "31%", "a red fox &lt;b&gt;at dawn&lt;/b&gt;"]) expect(html).toContain(text);
    expect(html).not.toContain("<b>at dawn</b>");
    expect(html).not.toContain("Confirm AI");
  });

  it("sends a disputed work's decision to Complaints instead of deciding it here", () => {
    const html = view({ ...detected, aiDetectionStatus: "disputed" });
    expect(html).toContain("Complaints");
    expect(html).not.toContain("Confirm AI");
    expect(html).not.toContain("Clear: made by hand");
  });

  it("says when a work was never scanned and when the file carries a marker", () => {
    expect(view({ ...detected, aiScore: undefined, aiModel: undefined })).toContain("Not scanned");
    expect(view({ ...detected, aiMetadataHit: true })).toContain("the file says it was made by an AI tool");
  });

  it("disables the rulings while saving and shows a failure", () => {
    expect(view(detected, { busy: true }).match(/disabled=""/g)).toHaveLength(2);
    expect(view(detected, { error: "Couldn't save" })).toContain("Couldn&#x27;t save");
  });

  it("offers nothing to decide for a settled work", () => {
    const html = view({ ...detected, aiDetectionStatus: "confirmed_ai" });
    expect(html).not.toContain("Confirm AI");
    expect(html).toContain("confirmed ai");
  });
});
