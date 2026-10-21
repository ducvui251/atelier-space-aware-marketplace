import { beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Artist } from "@/types";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@/components/artist/ArtistCard", () => ({
  ArtistCard: ({ artist }: { artist: Artist }) => <a href={`/artists/${artist.id}`}>{artist.displayName}</a>,
}));
vi.mock("@/components/artist/FollowButton", () => ({ FollowButton: () => <button>Follow</button> }));

import { FollowedArtistsList } from "./FollowedArtists";

beforeEach(() => { vi.stubGlobal("React", React); });

const artist = (id: string, displayName: string) => ({ id, displayName, location: "Hanoi" }) as Artist;

it("lists each followed artist with a link to the profile", () => {
  const html = renderToStaticMarkup(<FollowedArtistsList artists={[artist("a1", "Linh Tran"), artist("a2", "Minh Le")]} />);
  expect(html).toContain("Artists you follow");
  expect(html).toContain('href="/artists/a1"');
  expect(html).toContain("Linh Tran");
  expect(html).toContain('href="/artists/a2"');
  expect(html).toContain("Minh Le");
});

it("empty list says so and points to Browse artists", () => {
  const html = renderToStaticMarkup(<FollowedArtistsList artists={[]} />);
  expect(html).toContain("You aren&#x27;t following anyone yet");
  expect(html).toMatch(/<a[^>]*href="\/artists"[^>]*>Browse artists<\/a>/);
});
