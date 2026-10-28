import { beforeEach, expect, it, vi } from "vitest";
import type { Artwork } from "@/types";
import { loadArtworkFilterOptions, resetArtworkFilterOptionsCache } from "./artwork-filter-options";

const artwork = { style: ["Modern"], dominantColors: ["Red"] } as unknown as Artwork;

beforeEach(resetArtworkFilterOptionsCache);

it("fetches the catalog once within the TTL and again after it", async () => {
  const fetchAll = vi.fn(async () => [artwork]);
  const first = await loadArtworkFilterOptions(fetchAll, 0);
  await loadArtworkFilterOptions(fetchAll, 60_000);
  expect(fetchAll).toHaveBeenCalledTimes(1);
  expect(first.styleOptions).toEqual([{ value: "Modern", label: "Modern", count: 1 }]);
  await loadArtworkFilterOptions(fetchAll, 5 * 60_000);
  expect(fetchAll).toHaveBeenCalledTimes(2);
});

it("does not cache a failed fetch", async () => {
  const fetchAll = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue([artwork]);
  await expect(loadArtworkFilterOptions(fetchAll, 0)).rejects.toThrow("down");
  await expect(loadArtworkFilterOptions(fetchAll, 1)).resolves.toBeTruthy();
});
