import type { ArtworkOrientation } from "@/types";

export function artworkAspect(orientation: ArtworkOrientation): string {
  switch (orientation) {
    case "portrait":
      return "aspect-[9/11]";
    case "landscape":
      return "aspect-[11/8]";
    case "square":
      return "aspect-square";
  }
}

/** Width / height of the artwork frame — the numeric twin of artworkAspect(). */
export function artworkAspectRatio(orientation: ArtworkOrientation): number {
  return orientation === "portrait" ? 9 / 11 : orientation === "landscape" ? 11 / 8 : 1;
}

/** How wide the artwork hangs in a room, as a percentage of the room image's width. */
export function layoutWidthPct(orientation: ArtworkOrientation, scale: number): number {
  const base = orientation === "landscape" ? 34 : orientation === "square" ? 26 : 22;
  return Math.round(base * scale);
}
