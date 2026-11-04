import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

// a stand-in for next/image in the test: a plain <img> is exactly what it renders
// eslint-disable-next-line @next/next/no-img-element
vi.mock("next/image", () => ({ default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => <img src={src} alt={alt} className={className} /> }));

import { ArtworkImage } from "./ArtworkImage";

beforeEach(() => vi.stubGlobal("React", React));

it("renders the picture visible: nothing is hidden before JavaScript runs, so a picture can never stay invisible", () => {
  const html = renderToStaticMarkup(<ArtworkImage src="/a.jpg" alt="Blue Hour" className="object-cover" />);
  expect(html).toContain('class="object-cover"');
  expect(html).not.toContain("opacity-0");
});

it("leaves an above-the-fold (priority) picture alone", () => {
  expect(renderToStaticMarkup(<ArtworkImage src="/a.jpg" alt="Blue Hour" priority />)).not.toContain("opacity-0");
});

it("shows a 'No image' placeholder for a work without a picture", () => {
  const html = renderToStaticMarkup(<ArtworkImage src="" alt="Blue Hour" fill />);
  expect(html).toContain("No image");
  expect(html).toContain("absolute inset-0");
  expect(html).not.toContain("<img");
});
