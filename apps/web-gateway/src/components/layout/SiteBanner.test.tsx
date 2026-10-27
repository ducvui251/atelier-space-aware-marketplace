import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BannerView, bannerDurationSeconds } from "./SiteBanner";

beforeEach(() => vi.stubGlobal("React", React));

describe("bannerDurationSeconds", () => {
  it("scrolls at a readable pace: about 60 px a second, never faster than 8 s for a loop", () => {
    expect(bannerDurationSeconds(300)).toBe(8);
    expect(bannerDurationSeconds(1200)).toBe(20);
    expect(bannerDurationSeconds(0)).toBe(8);
  });
});

const view = (props: Partial<React.ComponentProps<typeof BannerView>> = {}) =>
  renderToStaticMarkup(<BannerView text="Free shipping on all original works this week" scroll={false} durationSeconds={12} onDismiss={() => {}} {...props} />);

describe("BannerView", () => {
  it("shows a short announcement as plain centred text, with a dismiss button", () => {
    const html = view();
    expect(html).toContain("Free shipping on all original works this week");
    expect(html).not.toContain("banner-marquee-track");
    expect(html).toMatch(/aria-label="Dismiss announcement"/);
    expect(html).toMatch(/role="region"[^>]*aria-label="Announcement"|aria-label="Announcement"[^>]*role="region"/);
  });

  it("scrolls a long announcement: two copies in a track, the second hidden from screen readers", () => {
    const html = view({ scroll: true, durationSeconds: 25 });
    expect(html).toContain("banner-marquee-track");
    expect(html).toContain("--banner-duration:25s");
    expect(html.split("Free shipping on all original works this week").length - 1).toBeGreaterThanOrEqual(2);
    expect(html).toMatch(/<span[^>]*aria-hidden="true"[^>]*>Free shipping/);
  });

  it("renders the text as text, never as HTML", () => {
    const html = view({ text: "<img src=x onerror=alert(1)>" });
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).not.toContain("<img");
  });
});
