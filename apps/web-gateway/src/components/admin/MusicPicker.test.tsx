import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MusicPicker } from "./MusicPicker";

beforeEach(() => vi.stubGlobal("React", React));

const tracks = [{ id: "a", title: "Air" }, { id: "b", title: "Nocturne" }];
const html = (value: string | null, disabled = false) => renderToStaticMarkup(<MusicPicker tracks={tracks} value={value} onChange={() => {}} noneLabel="Use homepage music" disabled={disabled} />);

describe("MusicPicker", () => {
  it("is the site's rounded dropdown (a native select's open list is square and cannot be styled)", () => {
    const out = html(null);
    expect(out).toContain('aria-label="Music"');
    expect(out).toContain("rounded-full");
    expect(out).not.toContain("<select");
  });

  it("shows the current track on the button, or the none option when there is no choice", () => {
    expect(html("b")).toMatch(/aria-label="Music"[^>]*>(?:<span[^>]*>)?Nocturne/);
    expect(html(null)).toMatch(/aria-label="Music"[^>]*>(?:<span[^>]*>)?Use homepage music/);
  });

  it("treats a track that no longer exists as no choice", () => {
    expect(html("gone")).toMatch(/aria-label="Music"[^>]*>(?:<span[^>]*>)?Use homepage music/);
  });

  it("can be disabled", () => {
    expect(html(null, true)).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Music"|<button[^>]*aria-label="Music"[^>]*disabled=""/);
  });
});
