import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AiLabelView, aiLabelNotice } from "./AiLabelPanel";

beforeEach(() => vi.stubGlobal("React", React));

const base = { id: "a1", creationMethod: "human" as const, aiDetectionStatus: "detected" as const };
const noop = () => {};
const view = (over: Partial<React.ComponentProps<typeof AiLabelView>> = {}) => renderToStaticMarkup(
  <AiLabelView artwork={base} open={false} form={{ reason: "", evidenceUrl: "" }} busy={false} error={null} onOpen={noop} onChange={noop} onSend={noop} {...over} />,
);

describe("aiLabelNotice", () => {
  it("says nothing about an ordinary work", () => {
    expect(aiLabelNotice({ creationMethod: "human", aiDetectionStatus: "clean" })).toBeNull();
    expect(aiLabelNotice({ creationMethod: "human", aiDetectionStatus: "cleared" })).toBeNull();
    expect(aiLabelNotice({})).toBeNull();
  });
  it("tells the artist where each state stands", () => {
    expect(aiLabelNotice({ aiDetectionStatus: "detected" })?.title).toBe("Detected as AI-generated");
    expect(aiLabelNotice({ aiDetectionStatus: "disputed" })?.title).toBe("AI label under review");
    expect(aiLabelNotice({ aiDetectionStatus: "confirmed_ai" })?.title).toBe("Confirmed as AI-generated");
    expect(aiLabelNotice({ creationMethod: "ai_generated", aiDetectionStatus: "clean" })?.title).toBe("AI-generated");
    expect(aiLabelNotice({ creationMethod: "ai_generated", aiDetectionStatus: "prompt_mismatch" })?.title).toBe("Waiting for review");
  });
});

describe("AiLabelView", () => {
  it("renders nothing for a work without an AI label", () => {
    expect(view({ artwork: { id: "a1", creationMethod: "human", aiDetectionStatus: "clean" } })).toBe("");
  });
  it("offers a detected work's artist a way to dispute it", () => {
    const html = view();
    expect(html).toContain("Detected as AI-generated");
    expect(html).toContain("Dispute this label");
    expect(html).not.toContain("Send dispute");
  });
  it("opens the form, and keeps Send disabled until the reason is long enough", () => {
    expect(view({ open: true })).toMatch(/<button[^>]*disabled=""[^>]*>Send dispute/);
    expect(view({ open: true, form: { reason: "Painted in oil over three weeks", evidenceUrl: "" } })).not.toMatch(/disabled=""[^>]*>Send dispute/);
  });
  it("shows why a dispute failed", () => {
    expect(view({ open: true, error: "This work is already under review" })).toContain("This work is already under review");
  });
  it("gives no dispute button to a work that is not detected", () => {
    const html = view({ artwork: { id: "a1", creationMethod: "ai_generated", aiDetectionStatus: "clean" } });
    expect(html).toContain("AI-generated");
    expect(html).not.toContain("Dispute this label");
    expect(view({ artwork: { id: "a1", creationMethod: "human", aiDetectionStatus: "disputed" } })).not.toContain("Dispute this label");
  });
});
