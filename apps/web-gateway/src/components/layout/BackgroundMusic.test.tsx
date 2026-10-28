import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { BackgroundMusic, MusicControl, parsePrefs, trackIdToPlay } from "./BackgroundMusic";

beforeEach(() => vi.stubGlobal("React", React));

describe("parsePrefs", () => {
  it("reads the saved volume and mute", () => {
    expect(parsePrefs('{"volume":0.7,"muted":true}')).toEqual({ volume: 0.7, muted: true });
  });

  it("keeps the volume between 0 and 1", () => {
    expect(parsePrefs('{"volume":5}').volume).toBe(1);
    expect(parsePrefs('{"volume":-2}').volume).toBe(0);
  });

  it("gives music on at a low volume when nothing usable is saved", () => {
    for (const raw of [null, "", "nope", "null", '{"volume":"loud"}']) expect(parsePrefs(raw)).toEqual({ volume: 0.4, muted: false });
  });
});

describe("trackIdToPlay", () => {
  it("keeps what is playing when the page wants the same track, swaps to a different one, and stops when there is none", () => {
    expect(trackIdToPlay("a", { id: "a" })).toBe("keep");
    expect(trackIdToPlay("a", { id: "b" })).toBe("swap");
    expect(trackIdToPlay(null, { id: "a" })).toBe("swap");
    expect(trackIdToPlay("a", null)).toBe("stop");
    expect(trackIdToPlay(null, null)).toBe("stop");
  });
});

describe("MusicControl", () => {
  const html = renderToStaticMarkup(<MusicControl silent={false} volume={0.4} onToggle={() => {}} onVolume={() => {}} />);

  it("sits at the bottom right and only shows its slider when the pointer or focus is on it", () => {
    expect(html).toContain("right-4");
    expect(html).toContain("group-hover:");
    expect(html).toContain("group-focus-within:");
  });

  it("floats above the full-screen 3D viewer (z-45) but below dialogs (z-50), so the volume stays reachable inside an exhibition", () => {
    expect(html).toContain("z-[46]");
    expect(html).not.toContain("z-30");
  });

  it("stays visible on both the dark hero and the light page by inverting against what is behind it, until hovered", () => {
    expect(html).toContain("mix-blend-difference");
    expect(html).toContain("group-hover:mix-blend-normal");
  });

  it("has a mute button and a volume slider, and no off switch", () => {
    expect(html).toContain('aria-label="Mute music"');
    expect(html).toMatch(/type="range"[^>]*aria-label="Music volume"|aria-label="Music volume"[^>]*type="range"/);
    expect(html).not.toMatch(/turn off|stop music/i);
  });

  it("offers to unmute when silent", () => {
    expect(renderToStaticMarkup(<MusicControl silent volume={0.4} onToggle={() => {}} onVolume={() => {}} />)).toContain('aria-label="Unmute music"');
  });
});

describe("BackgroundMusic before any track is known", () => {
  const html = renderToStaticMarkup(<BackgroundMusic />);

  it("renders only the hidden looping audio element, with nothing to download and no control", () => {
    expect(html).toMatch(/<audio[^>]*\sloop=""/);
    expect(html).not.toMatch(/<audio[^>]*\ssrc=/);
    expect(html).not.toContain("Mute music");
    expect(html).not.toContain('type="range"');
  });
});
