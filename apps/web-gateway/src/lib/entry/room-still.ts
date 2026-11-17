/**
 * The picture the walk-in grows into for an exhibition, the same on every way in (card, landing page, "Explore more", the home door):
 * the room's own render when it has one, otherwise the gallery photo of the Exhibitions tab. Never an artwork's picture: a small
 * artwork blown up to the whole window is a block of pixels.
 */
export const GALLERY_STILL = "/stage/exhibitions-1920.webp";

export const roomStillUrl = (thumbnailFile?: string | null) => (thumbnailFile ? `/pre-made-models/${thumbnailFile}` : GALLERY_STILL);

/** For a thumbnail that may be an uploaded picture or a room render (the "Explore more" list): only a room render qualifies. */
export const roomStillFromThumbnail = (thumbnailUrl?: string) => (thumbnailUrl?.startsWith("/pre-made-models/") ? thumbnailUrl : GALLERY_STILL);
