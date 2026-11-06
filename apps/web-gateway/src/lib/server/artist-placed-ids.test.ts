import { expect, it, vi } from "vitest";
import { MAX_PLACED_IDS } from "@atelier/contracts";
import { TooManyPlacedError, artistPlacedArtworkIds } from "./artist-placed-ids";

const ids = (n: number, prefix = "a") => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

it("is the exhibited works cut down to the ones this artist owns, without repeats", async () => {
  const placed = await artistPlacedArtworkIds("artist", { featured: async () => ["a", "b", "b", "z"], mine: async () => ["a", "b", "c"] });
  expect(placed).toEqual(["a", "b"]);
});

it("asks the owned ids for this artist", async () => {
  const mine = vi.fn().mockResolvedValue([]);
  await artistPlacedArtworkIds("artist-1", { featured: async () => [], mine });
  expect(mine).toHaveBeenCalledWith("artist-1");
});

it("fails when a lookup fails, rather than returning an empty set that would filter wrongly", async () => {
  await expect(artistPlacedArtworkIds("a", { featured: async () => { throw new Error("room-preview down"); }, mine: async () => [] })).rejects.toThrow("room-preview down");
});

it("refuses a set too big to travel in the query string", async () => {
  const many = ids(MAX_PLACED_IDS + 1);
  await expect(artistPlacedArtworkIds("a", { featured: async () => many, mine: async () => many })).rejects.toBeInstanceOf(TooManyPlacedError);
  const ok = ids(MAX_PLACED_IDS);
  expect(await artistPlacedArtworkIds("a", { featured: async () => ok, mine: async () => ok })).toHaveLength(MAX_PLACED_IDS);
});
