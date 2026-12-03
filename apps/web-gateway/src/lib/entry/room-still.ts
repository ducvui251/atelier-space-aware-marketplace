/**
 * The picture the walk-in grows into for an exhibition, the same on every way in (card, landing page, "Explore more", the home door):
 * the room's own render when it has one, otherwise the gallery photo of the Exhibitions tab. Never an artwork's picture: a small
 * artwork blown up to the whole window is a block of pixels.
 */
export const GALLERY_STILL = "/stage/exhibitions-1920.webp";

export const roomStillUrl = (thumbnailFile?: string | null) => (thumbnailFile ? `/pre-made-models/${thumbnailFile}` : GALLERY_STILL);

/** For a thumbnail that may be an uploaded picture or a room render (the "Explore more" list): only a room render qualifies. */
export const roomStillFromThumbnail = (thumbnailUrl?: string) => (thumbnailUrl?.startsWith("/pre-made-models/") ? thumbnailUrl : GALLERY_STILL);

/**
 * The walk-in's first choice: this exhibition's own room as the visitor will first see it, works and all. A capture of the
 * viewer's first frame (public/stage/entry/<slug>.webp, 2.2:1), so it lines up with the live room on any narrower screen.
 * Null for a walk-in aimed at one artwork, which stands somewhere else.
 */
export function entryViewUrl(href: string): string | null {
  const [path, query] = href.split("?");
  return new URLSearchParams(query).has("artwork") ? null : `/stage/entry/${path.split("/").pop()}.webp`;
}
