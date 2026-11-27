import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Exhibition } from "@atelier/contracts";
import { ExhibitionDetailBody } from "./ExhibitionDetail";

beforeEach(() => vi.stubGlobal("React", React));

const exhibition = {
  id: "e1", title: "Autumn Light", slug: "autumn-light", description: "Late works <i>in oil</i>", status: "published", type: "public", featured: true,
  creatorType: "artist", creatorId: "ar1", roomTemplateId: "t1", artworkCount: 7, totalSlots: 12, usedSlots: 7, createdAt: "2026-09-01T10:00:00Z", updatedAt: "2026-10-01T10:00:00Z",
} as unknown as Exhibition;
const html = (extra: Partial<React.ComponentProps<typeof ExhibitionDetailBody>> = {}) => renderToStaticMarkup(<ExhibitionDetailBody exhibition={exhibition} creatorName="Maria Wood" {...extra} />);

describe("ExhibitionDetailBody", () => {
  it("shows the exhibition's information without leaving the admin area", () => {
    const out = html();
    for (const text of ["Autumn Light", "/exhibitions/autumn-light", "Published", "Group Exhibition", "Maria Wood", "7 artworks", "7 of 12 slots", "Featured"]) expect(out).toContain(text);
  });

  it("shows the description as text, never as HTML", () => {
    const out = html();
    expect(out).toContain("Late works &lt;i&gt;in oil&lt;/i&gt;");
    expect(out).not.toContain("<i>in oil</i>");
  });

  it("falls back to the creator type when the name is unknown, and copes with a curated exhibition", () => {
    const out = html({ creatorName: undefined, exhibition: { ...exhibition, creatorType: "admin", type: "individual", featured: false, totalSlots: undefined } as Exhibition });
    expect(out).toContain("Admin");
    expect(out).toContain("Curated Exhibition");
    expect(out).not.toContain("slots");
    expect(out).not.toContain("Featured");
  });

  it("labels an artist's private group as such, not as a curated exhibition", () => {
    const out = html({ exhibition: { ...exhibition, creatorType: "artist", type: "private" } as Exhibition });
    expect(out).toContain("Private group");
    expect(out).not.toContain("Curated Exhibition");
  });

  it("reads Postgres-style timestamps (2026-09-16 07:22:27.5+00) as real dates", () => {
    const out = html({ exhibition: { ...exhibition, createdAt: "2026-09-16 12:00:00.5+00" } as Exhibition });
    expect(out).toContain("Sep 16, 2026");
    expect(out).not.toContain("Invalid Date");
  });
});
