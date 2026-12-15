import { beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Artist, Artwork } from "@/types";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/artworks/art-1" }));
vi.mock("@/lib/client/hooks", () => ({
  useAuth: () => ({ currentUser: null }),
  useCart: () => ({ cartArtworkIds: [], addToCart: vi.fn() }),
  useSaved: () => ({ isSaved: () => false, toggleSaved: vi.fn() }),
  useAppState: () => ({ currentUser: null, isFollowing: () => false, toggleFollow: vi.fn() }),
}));
vi.mock("@/components/artwork/ArtworkImage", () => ({ ArtworkImage: () => null }));
vi.mock("@/components/artwork/ArtworkArViewer", () => ({ ArtworkArViewer: () => null }));
vi.mock("@/components/artwork/ArtworkArQrModal", () => ({ ArtworkArQrModal: () => null }));
vi.mock("@/components/artwork/ExploreSwitch", () => ({ ExploreSwitch: () => null }));

import { ArtworkDetailClient } from "./ArtworkDetailClient";

const artwork = {
  id: "art-1", artistId: "artist-1", title: "Blue Hour", artist: "Ada", price: 100, currency: "USD", widthCm: 10, heightCm: 20, year: 2020,
  orientation: "portrait", editionType: "original", verificationStatus: "verified", availability: "available", imageUrl: "/x.jpg",
  medium: "Oil", style: ["Abstract"], dominantColors: ["Blue"], description: "A quiet piece.",
} as unknown as Artwork;
const artist = (location: string) => ({ id: "artist-1", displayName: "Ada", bio: "", imageUrl: "/a.jpg", location, verificationStatus: "verified" }) as unknown as Artist;

beforeEach(() => { vi.stubGlobal("React", React); });

const html = (location: string) => renderToStaticMarkup(<ArtworkDetailClient artwork={artwork} artist={artist(location)} related={[]} />);

it("Save has the same outlined box as Add to cart, so it does not vanish into the glass background", () => {
  const buttonOf = (label: string) => html("Kyoto").match(new RegExp(`<button[^>]*class="([^"]*)"[^>]*>(?:(?!</button>).)*${label}`))?.[1];
  expect(buttonOf("Save")).toBe(buttonOf("Add to cart"));
});

it("ships from the artist's location", () => {
  expect(html("Kyoto, Japan")).toContain("Ships in 3–5 business days from Kyoto, Japan.");
});

it("an artist without a location ships from the studio, never from an empty place", () => {
  const out = html("");
  expect(out).toContain("business days from the studio.");
  expect(out).not.toContain("days from .");
});
