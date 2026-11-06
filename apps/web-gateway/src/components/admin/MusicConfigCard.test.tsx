import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MusicConfigCard } from "./MusicConfigCard";

beforeEach(() => vi.stubGlobal("React", React));

const tracks = [
  { id: "a", title: "Bach Air", sizeBytes: 7_555_296, createdAt: "2026-10-28T10:00:00Z" },
  { id: "b", title: "Nocturne", sizeBytes: 6_000_000, createdAt: "2026-10-28T09:00:00Z" },
];
const html = (music = { homeTrackId: "a" as string | null, tracks }) => renderToStaticMarkup(<MusicConfigCard music={music} onSaved={() => {}} />);

describe("MusicConfigCard", () => {
  it("shows the homepage choice and the library with sizes in MB", () => {
    const out = html();
    expect(out).toContain("Homepage music");
    expect(out).toMatch(/aria-label="Music"[^>]*>(?:<span[^>]*>)?Bach Air/);
    expect(out).toContain("7.2 MB");
    expect(out).toContain("Nocturne");
  });

  it("offers an upload that takes FLAC, WAV, OGG and MP3 and says it converts", () => {
    const out = html();
    expect(out).toContain('type="file"');
    expect(out).toContain(".flac,.wav,.ogg,.mp3");
    expect(out).toMatch(/converted|converts/i);
  });

  it("has a delete button for each track", () => {
    const out = html();
    expect(out).toContain('aria-label="Delete Bach Air"');
    expect(out).toContain('aria-label="Delete Nocturne"');
  });

  it("explains an empty library instead of showing an empty list", () => {
    expect(html({ homeTrackId: null, tracks: [] })).toContain("No tracks yet");
  });
});
