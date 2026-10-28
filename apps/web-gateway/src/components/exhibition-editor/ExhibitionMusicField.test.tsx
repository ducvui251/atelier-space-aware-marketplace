import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExhibitionMusicField } from "./ExhibitionMusicField";

beforeEach(() => vi.stubGlobal("React", React));

describe("ExhibitionMusicField", () => {
  it("offers a Music choice that defaults to the homepage music, and no way to upload", () => {
    const out = renderToStaticMarkup(<ExhibitionMusicField musicTrackId={null} disabled={false} onChange={() => {}} />);
    expect(out).toContain("Music");
    expect(out).toContain("Use homepage music");
    expect(out).not.toContain('type="file"');
  });
});
