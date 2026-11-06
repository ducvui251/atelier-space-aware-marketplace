import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { ArtworkForm } from "./ArtworkForm";

beforeEach(() => vi.stubGlobal("React", React));
const html = () => renderToStaticMarkup(<ArtworkForm submitLabel="Create listing" />);

it("names every plain field by wrapping it in its label (screen readers announce Title, Width, Price...)", () => {
  const out = html();
  for (const label of ["Title *", "Width (cm) *", "Height (cm) *", "Price (USD) *", "Year *"]) {
    expect(out).toMatch(new RegExp(`<label[^>]*><span class="text-label text-foreground">${label.replace(/[()*]/g, "\\$&")}</span><input`));
  }
});

it("labels the chip and dropdown fields as groups instead of wrapping their buttons in a label (a click on the label must not press the first chip)", () => {
  const out = html();
  for (const label of ["Artwork type \\* \\(pick all that apply\\)", "Subject \\(optional\\)", "How was this made\\? \\*", "Edition \\*"]) {
    expect(out).toMatch(new RegExp(`<div role="group" aria-labelledby="([^"]+)"[^>]*><span id="\\1"[^>]*>${label}</span>`));
  }
  expect(out).not.toMatch(/<label[^>]*><span[^>]*>Artwork type/);
});

it("holds the preview frame to the screen width (it was a fixed 384px, wider than a phone)", () => {
  expect(html()).toContain("w-full max-w-96");
  expect(html()).not.toMatch(/class="w-96 /);
});
