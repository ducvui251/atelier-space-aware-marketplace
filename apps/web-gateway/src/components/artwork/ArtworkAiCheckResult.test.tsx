import { describe, expect, it } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ArtworkAiCheckResult } from "./ArtworkForm";

describe("artwork upload AI check", () => {
  it("shows the detector's result before the artwork is submitted", () => {
    expect(renderToStaticMarkup(<ArtworkAiCheckResult result={{ score: 0.992, metadataHit: false }} />)).toContain("99% likelihood of AI generation");
  });

  it("distinguishes an AI marker from an unavailable detector", () => {
    expect(renderToStaticMarkup(<ArtworkAiCheckResult result={{ metadataHit: true }} />)).toContain("AI-generation marker");
    expect(renderToStaticMarkup(<ArtworkAiCheckResult result={{ metadataHit: false }} />)).toContain("AI check unavailable");
  });
});
