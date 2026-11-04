import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AiGalleryConfigForm, describeSync } from "./AiGalleryConfigCard";

beforeEach(() => vi.stubGlobal("React", React));

const config = { autoCreate: true, templateId: null, defaultTemplateId: "the-picture-gallery", templateIds: ["the-picture-gallery", "sbhs-art-gallery"] };
const noop = () => {};
const view = (over: Partial<React.ComponentProps<typeof AiGalleryConfigForm>> = {}) => renderToStaticMarkup(
  <AiGalleryConfigForm config={config} busy={false} error={null} message={null} onToggle={noop} onTemplate={noop} onSync={noop} {...over} />,
);

describe("AiGalleryConfigForm", () => {
  it("explains that AI works are hung automatically and never sold", () => {
    const html = view();
    expect(html).toContain("AI galleries");
    expect(html).toContain("never sold");
    expect(html).toContain('aria-checked="true"');
  });
  it("offers the largest room by default and every template", () => {
    const html = view();
    expect(html).toContain("Largest room (the-picture-gallery)");
    expect(html).toContain("sbhs-art-gallery");
  });
  it("shows the switch off, and cannot create an exhibition while automatic creation is off", () => {
    const html = view({ config: { ...config, autoCreate: false } });
    expect(html).toContain('aria-checked="false"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Create AI exhibition now/);
  });
  it("disables everything while working, and shows an error or the result", () => {
    expect(view({ busy: true }).match(/disabled=""/g)?.length).toBeGreaterThanOrEqual(4);
    expect(view({ error: "Save failed" })).toContain("Save failed");
    expect(view({ message: "Done: hung 2 artworks." })).toContain("Done: hung 2 artworks.");
  });
});

describe("describeSync", () => {
  it("says what changed in plain words", () => {
    expect(describeSync({ removed: 0, placed: 3, created: 1, leftover: 0 })).toBe("Done: hung 3 artworks, opened 1 new AI gallery.");
    expect(describeSync({ removed: 0, placed: 6, created: 2, leftover: 0 })).toBe("Done: hung 6 artworks, opened 2 new AI galleries.");
    expect(describeSync({ removed: 2, placed: 1, created: 0, leftover: 4 })).toBe("Done: hung 1 artwork, took down 2. 4 still waiting for a free frame.");
  });
  it("says when there is nothing to do", () => {
    expect(describeSync({ removed: 0, placed: 0, created: 0, leftover: 0 })).toBe("Nothing to change.");
    expect(describeSync({ removed: 0, placed: 0, created: 0, leftover: 2 })).toBe("Nothing to change. 2 still waiting for a free frame.");
  });
});
