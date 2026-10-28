import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Exhibition } from "@atelier/contracts";
import { ExhibitionMusicButton } from "./ExhibitionMusicButton";

beforeEach(() => vi.stubGlobal("React", React));

describe("ExhibitionMusicButton", () => {
  it("is a Music button that stays closed until it is pressed", () => {
    const out = renderToStaticMarkup(<ExhibitionMusicButton exhibition={{ id: "e1", title: "Autumn" } as Exhibition} onChanged={() => {}} />);
    expect(out).toContain("Music");
    expect(out).not.toContain("Use homepage music");
  });
});
