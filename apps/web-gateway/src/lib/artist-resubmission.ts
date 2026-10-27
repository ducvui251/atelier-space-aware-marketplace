import type { Artist } from "@/types";

/** One line for the admin queue about a profile the artist sent back: their message plus the reason it was rejected before. */
export function resubmissionNote(artist: Pick<Artist, "resubmissionMessage" | "verificationNote">): string | undefined {
  if (!artist.resubmissionMessage) return undefined;
  const earlier = artist.verificationNote ? ` · Earlier reason: ${artist.verificationNote}` : "";
  return `Resubmitted: “${artist.resubmissionMessage}”${earlier}`;
}
