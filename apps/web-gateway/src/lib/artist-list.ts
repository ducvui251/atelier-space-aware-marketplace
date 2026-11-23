import type { Artist } from "@/types";

export const ARTISTS_PER_PAGE = 12;

/** Artists with a portrait come first (their order otherwise kept), so the first pages are not full of empty frames. */
export function pageOfArtists(artists: Artist[], page: number, size = ARTISTS_PER_PAGE) {
  const sorted = [...artists].sort((a, b) => Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)));
  const totalPages = Math.max(1, Math.ceil(sorted.length / size));
  const current = Math.min(Math.max(1, page), totalPages);
  return { items: sorted.slice((current - 1) * size, current * size), page: current, totalPages };
}

/** "Carlo Dolci" -> "CD": up to two capital letters for the frame shown when an artist has no portrait. */
export function initialsOf(name: string): string {
  const words = name.replace(/["“”().,]/g, " ").split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((w) => Array.from(w)[0].toUpperCase()).join("") || "?";
}
