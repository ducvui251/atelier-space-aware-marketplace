import { expect, it } from "vitest";
import { followedSectionState, isOwnArtistProfile } from "./follow";

it("only the artist's own profile counts as own", () => {
  expect(isOwnArtistProfile({ artistId: "a1" }, "a1")).toBe(true);
  expect(isOwnArtistProfile({ artistId: "a1" }, "a2")).toBe(false);
  expect(isOwnArtistProfile(null, "a1")).toBe(false);
  expect(isOwnArtistProfile({}, "a1")).toBe(false);
});

it("Saved's followed section: hidden signed out, nothing while loading, then the list", () => {
  const user = { id: "u1" };
  const artists: unknown[] = [];
  expect(followedSectionState({ currentUser: null, followsLoaded: true, artists })).toBe("hidden");
  expect(followedSectionState({ currentUser: user, followsLoaded: false, artists })).toBe("loading");
  expect(followedSectionState({ currentUser: user, followsLoaded: true, artists: null })).toBe("loading");
  expect(followedSectionState({ currentUser: user, followsLoaded: true, artists })).toBe("list");
});
