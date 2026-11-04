import { isMadeWithAi, type Artwork } from "@atelier/contracts";
import type { ArtworkSearchFilters } from "../transport/v1.ts";

/** "a,b" -> ["a","b"]; blanks dropped, so a stray comma never filters everything out. */
function listOf(value: string | undefined): string[] {
  return (value ?? "").split(",").map((part) => part.trim()).filter(Boolean);
}

/** A work's longest side: small up to 50 cm, medium up to 100, large up to 150, xl beyond. */
function sizeBucket(longestCm: number): string {
  return longestCm <= 50 ? "small" : longestCm <= 100 ? "medium" : longestCm <= 150 ? "large" : "xl";
}

/** "0-250,501-1000,2001-" -> [[0,250],[501,1000],[2001,Infinity]]; pieces that are not numbers are ignored. */
function priceRangesOf(value: string | undefined): [number, number][] {
  return listOf(value).flatMap((piece): [number, number][] => {
    const [low, high = ""] = piece.split("-");
    const min = low === "" ? 0 : Number(low);
    const max = high === "" ? Infinity : Number(high);
    return Number.isFinite(min) && !Number.isNaN(max) && min <= max ? [[min, max]] : [];
  });
}

export function searchArtworks(artworks: readonly Artwork[], filters: ArtworkSearchFilters): Artwork[] {
  let result = [...artworks];
  const q = filters.q?.toLowerCase();
  if (q) result = result.filter((artwork) => [artwork.title, artwork.artist, artwork.medium, ...artwork.style, ...artwork.dominantColors].join(" ").toLowerCase().includes(q));
  const style = listOf(filters.style);
  const color = listOf(filters.color);
  if (style.length) result = result.filter((artwork) => artwork.style.some((value) => style.includes(value)));
  if (color.length) result = result.filter((artwork) => artwork.dominantColors.some((value) => color.includes(value)));
  const orientation = listOf(filters.orientation);
  const edition = listOf(filters.edition);
  const availability = listOf(filters.availability);
  if (orientation.length) result = result.filter((artwork) => orientation.includes(artwork.orientation));
  if (edition.length) result = result.filter((artwork) => edition.includes(artwork.editionType));
  if (availability.length) result = result.filter((artwork) => availability.includes(artwork.availability));
  const size = listOf(filters.size);
  if (size.length) result = result.filter((artwork) => size.includes(sizeBucket(Math.max(artwork.widthCm, artwork.heightCm))));
  if (filters.kind) result = result.filter((artwork) => isMadeWithAi(artwork) === (filters.kind === "ai"));
  const ranges = priceRangesOf(filters.priceRanges);
  if (ranges.length) result = result.filter((artwork) => ranges.some(([min, max]) => artwork.price >= min && artwork.price <= max));
  const minPrice = filters.minPrice;
  const maxPrice = filters.maxPrice;
  if (minPrice !== undefined) result = result.filter((artwork) => artwork.price >= minPrice);
  if (maxPrice !== undefined) result = result.filter((artwork) => artwork.price <= maxPrice);
  return result;
}
