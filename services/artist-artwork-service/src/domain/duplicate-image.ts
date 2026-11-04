import type { AiDetectionStatus } from "@atelier/contracts";

/** Two pictures whose perceptual hashes differ in at most this many of 64 bits are treated as the same picture. */
export const DUPLICATE_HAMMING_THRESHOLD = 6;

export interface DuplicateMatch { id: string; artistId: string; title: string; aiDetectionStatus: AiDetectionStatus }

export type DuplicateOutcome = {
  /** An earlier verdict by an admin on the same artist's copy of this picture, carried over so a re-upload cannot undo it. */
  inheritStatus?: "cleared" | "confirmed_ai";
  /** Someone else's artwork this looks like: the admin is told, and decides in the normal review. */
  copyOf?: { id: string; title: string };
};

/**
 * What an upload's near-duplicates mean for it:
 *  - the artist's own earlier copy that an admin ruled on (cleared or confirmed AI): the ruling follows the picture;
 *  - another artist's work: a possible copy for the admin to look at.
 * Matches that are the artwork itself are ignored by the caller.
 */
export function decideDuplicate(matches: readonly DuplicateMatch[], artistId: string): DuplicateOutcome {
  const outcome: DuplicateOutcome = {};
  const own = matches.filter((match) => match.artistId === artistId);
  // An admin's "cleared" outranks "confirmed_ai" if the artist somehow has both, because it is the artist's own proof being accepted.
  const ruled = own.find((match) => match.aiDetectionStatus === "cleared") ?? own.find((match) => match.aiDetectionStatus === "confirmed_ai");
  if (ruled) outcome.inheritStatus = ruled.aiDetectionStatus as "cleared" | "confirmed_ai";
  const other = matches.find((match) => match.artistId !== artistId);
  if (other) outcome.copyOf = { id: other.id, title: other.title };
  return outcome;
}
