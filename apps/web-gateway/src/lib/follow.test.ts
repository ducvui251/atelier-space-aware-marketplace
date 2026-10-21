import { expect, it } from "vitest";
import { isOwnArtistProfile } from "./follow";

it("only the artist's own profile counts as own", () => {
  expect(isOwnArtistProfile({ artistId: "a1" }, "a1")).toBe(true);
  expect(isOwnArtistProfile({ artistId: "a1" }, "a2")).toBe(false);
  expect(isOwnArtistProfile(null, "a1")).toBe(false);
  expect(isOwnArtistProfile({}, "a1")).toBe(false);
});
