import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformHealth } from "./PlatformHealth";

beforeEach(() => vi.stubGlobal("React", React));

const view = (props: Partial<React.ComponentProps<typeof PlatformHealth>> = {}) =>
  renderToStaticMarkup(
    <PlatformHealth
      verification={{ artists: { pending: 0, verified: 13, rejected: 0 }, artworks: { pending: 9, verified: 4644, rejected: 52 } }}
      complaints={{ open: 3, resolved: 2, rejected: 0 }}
      {...props}
    />,
  );

describe("PlatformHealth", () => {
  it("states the artwork verification split in words and the approval rate among reviewed work", () => {
    const html = view();
    expect(html).toContain('aria-label="Artwork verification: 4644 verified, 9 pending, 52 rejected"');
    expect(html).toContain("98.9% approved");
  });

  it("keeps a tiny pending slice visible", () => {
    expect(view()).toContain("min-width:6px");
  });

  it("states the complaints split in words with the total in the middle", () => {
    const html = view();
    expect(html).toContain('aria-label="Complaints: 3 open, 2 resolved, 0 rejected"');
    expect(html).toMatch(/<text[^>]*>5<\/text>/);
  });

  it("links every legend entry to the filtered list", () => {
    const html = view();
    for (const href of ["/admin/artworks?status=verified", "/admin/artworks?status=pending", "/admin/artworks?status=rejected", "/admin/complaints?status=open", "/admin/complaints?status=resolved", "/admin/artists?status=verified"]) {
      expect(html).toContain(`href="${href}"`);
    }
  });

  it("keeps every link a comfortable touch target", () => {
    const links = view().match(/<a [^>]*>/g) ?? [];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link).toContain("min-h-11");
  });

  it("has no approval rate before anything is reviewed, and an empty donut with no complaints", () => {
    const html = view({ verification: { artists: {}, artworks: { pending: 2 } }, complaints: { open: 0, resolved: 0, rejected: 0 } });
    expect(html).not.toContain("NaN");
    expect(html).not.toContain("approved");
    expect(html).toMatch(/<text[^>]*>0<\/text>/);
  });
});
