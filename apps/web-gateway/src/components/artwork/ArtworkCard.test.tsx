import { beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Artwork } from "@/types";
import { buttonVariants } from "@/components/ui/button";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/client/hooks", () => ({
  useAppState: () => ({ currentUser: null }),
  useSaved: () => ({ isSaved: () => false, toggleSaved: vi.fn() }),
}));
vi.mock("./ArtworkImage", () => ({ ArtworkImage: () => null }));
vi.mock("./SaveButton", () => ({ SaveButton: () => null }));

import { ArtworkCard } from "./ArtworkCard";

const artwork = {
  id: "art-1",
  title: "Blue Hour",
  artist: "Ada",
  price: 100,
  currency: "USD",
  widthCm: 10,
  heightCm: 20,
  orientation: "portrait",
  editionType: "original",
  verificationStatus: "verified",
  availability: "available",
  imageUrl: "/x.jpg",
} as unknown as Artwork;

beforeEach(() => { vi.stubGlobal("React", React); });

const html = (explore?: { slug: string }) => renderToStaticMarkup(<ArtworkCard artwork={artwork} explore={explore} />);

it("renders no Explore more without the prop", () => {
  expect(html()).not.toContain("Explore more");
});

it('renders an Explore more exhibition chooser', () => {
  const out = html({ slug: "spring show" });
  expect(out).toContain('aria-label="Explore more: Blue Hour"');
  expect(out).toContain('aria-haspopup="dialog"');
  expect(out).toContain("Explore more");
});

it("never nests an anchor inside an anchor", () => {
  const anchors = html({ slug: "s" }).match(/<a [^>]*>[\s\S]*?<\/a>/g) ?? [];
  expect(anchors).toHaveLength(1);
  for (const a of anchors) expect(a.slice(2).match(/<a[\s>]/g) ?? []).toHaveLength(0);
});

it("the card's own link still points to /artworks/<id>", () => {
  expect(html({ slug: "s" })).toContain('href="/artworks/art-1"');
});

const classes = (out: string, re: RegExp) => (out.match(re)?.[1] ?? "").replaceAll("&amp;", "&").split(/\s+/);

it("pins a compact primary Explore link on the meta row, without the old row spacing", () => {
  const cls = classes(html({ slug: "s" }), /<button [^>]*aria-label="Explore more[^>]*class="([^"]*)"/);
  const primary = buttonVariants({ variant: "primary", size: "sm" }).split(/\s+/).filter((c) => c !== "h-9" && c !== "px-4");
  for (const c of ["absolute", "right-0", "-bottom-1.5", "h-7", "px-3", ...primary]) expect(cls).toContain(c);
  for (const c of ["bottom-0", "mt-3", "h-9", "px-4"]) expect(cls).not.toContain(c);
});

const frame = (art: Partial<Artwork>, uniform?: boolean) =>
  renderToStaticMarkup(<ArtworkCard artwork={{ ...artwork, ...art } as Artwork} uniform={uniform} />).match(/class="relative w-full overflow-hidden rounded-lg bg-muted ([^"]*)"/)?.[1];

it("uniform frames every work alike, whatever its orientation; without it the frame follows the orientation", () => {
  const frames = (["portrait", "landscape", "square"] as const).map((orientation) => frame({ orientation }, true));
  expect(new Set(frames).size).toBe(1);
  expect(frames[0]).toBe("aspect-[9/11]");
  expect(new Set((["portrait", "landscape", "square"] as const).map((orientation) => frame({ orientation }))).size).toBe(3);
});

it("uniform reserves two title lines and clips a longer title and artist, so card heights match", () => {
  const out = renderToStaticMarkup(<ArtworkCard artwork={{ ...artwork, title: "A very long title ".repeat(8) } as Artwork} uniform />);
  expect(out).toMatch(/<h3 class="[^"]*line-clamp-2 min-h-\[2lh\]/);
  expect(out).toMatch(/<p class="[^"]*truncate[^"]*">Ada/);
  expect(html()).not.toContain("line-clamp-2");
});

it("the wrapper hugs its content (self-start, relative) only when explore is set", () => {
  const wrapper = /^<div class="([^"]*)"/;
  expect(classes(html({ slug: "s" }), wrapper)).toEqual(expect.arrayContaining(["self-start", "relative"]));
  expect(html()).toMatch(/^<div><a /);
});
