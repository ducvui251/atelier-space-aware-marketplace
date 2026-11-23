import { beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Artist } from "@/types";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/image", () => ({ default: (props: { alt: string; src: string }) => <img alt={props.alt} src={props.src} /> }));

import { ArtistCard } from "./ArtistCard";

beforeEach(() => { vi.stubGlobal("React", React); });

const artist = (imageUrl: string) => ({ id: "a1", displayName: "Carlo Dolci", location: "Florence", imageUrl, verificationStatus: "verified" }) as Artist;

it("shows the portrait when there is one", () => {
  const html = renderToStaticMarkup(<ArtistCard artist={artist("/p.jpg")} />);
  expect(html).toContain("Portrait of Carlo Dolci");
});

it("shows the artist's initials, not a No image box, when there is no portrait", () => {
  const html = renderToStaticMarkup(<ArtistCard artist={artist("")} />);
  expect(html).toContain(">CD<");
  expect(html).not.toContain("No image");
});
