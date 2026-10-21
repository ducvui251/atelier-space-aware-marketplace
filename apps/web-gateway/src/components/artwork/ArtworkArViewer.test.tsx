import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("React", React);
vi.mock("@/lib/ar/use-artwork-ar-qr", () => ({ useArtworkArQr: () => ({ arLink: undefined, qrDataUrl: null }) }));

import { ArtworkArViewer } from "./ArtworkArViewer";

describe("ArtworkArViewer (the panel a scanned ?ar=1 link opens)", () => {
  const html = renderToStaticMarkup(<ArtworkArViewer artworkId="a1" title="Blue Wall" onClose={() => {}} />);

  it("shows the View in AR notice naming the artwork", () => {
    expect(html).toContain('role="status"');
    expect(html).toContain("View in AR");
    expect(html).toContain("place Blue Wall on your own wall");
  });

  it("leaves room under the sticky header so it can be scrolled into view", () => {
    expect(html).toContain("scroll-mt-20");
  });
});
