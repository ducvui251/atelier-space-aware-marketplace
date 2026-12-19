import type { Artwork, ExhibitionCreatorType, ExhibitionType } from "./index.ts";
import { isAiLabelled } from "./ai-detection.ts";

/**
 * AI exhibitions hang only AI-labelled works (declared AI, marked by the generator, or detected and not cleared);
 * every other exhibition hangs none. Who fills an AI exhibition is its `fillMode`:
 *   auto       the system hangs the AI pool (and creates new "AI Gallery #n" rooms as it fills)
 *   open_call  a group room where artists place their own AI works through the contribution flow
 *   manual     an individually curated room or a private group filled by its members
 */
export type ExhibitionContentKind = "regular" | "ai";
export type ExhibitionFillMode = "manual" | "open_call" | "auto";

/** Fixed theme of AI group exhibitions. Public groups require a theme once published. */
export const AI_EXHIBITION_THEME = "AI-generated";

/** Owner id of exhibitions the system creates itself (creator_id has no foreign key, so a fixed marker is enough). */
export const AI_GALLERY_SYSTEM_ID = "00000000-0000-4000-8000-00000000a1a1";

/** Why a requested exhibition kind/fill mode combination is not allowed, or null when it is. */
export function aiExhibitionCreateError(input: { type?: ExhibitionType; creatorType: ExhibitionCreatorType; contentKind?: ExhibitionContentKind; fillMode?: ExhibitionFillMode }): string | null {
  const type = input.type ?? "individual";
  const contentKind = input.contentKind ?? "regular";
  const fillMode = input.fillMode ?? "manual";
  if (contentKind === "regular") return fillMode === "manual" ? null : "Only AI exhibitions can be filled automatically or by open call";
  if (type === "private") return fillMode === "manual" ? null : "An invite-only AI exhibition is filled by its members";
  if (type === "individual") return fillMode === "manual" ? null : "An individual AI exhibition is curated by hand";
  if (fillMode === "auto" && input.creatorType !== "admin") return "Only an admin can enable automatic filling for an AI exhibition";
  return fillMode === "manual" ? "A public AI exhibition is filled automatically or by open call" : null;
}

/**
 * Whether an artwork may hang in an exhibition of this kind. A work held for a prompt mismatch is never hung:
 * it waits for an admin to look at it first.
 */
export function artworkFitsExhibitionKind(artwork: Pick<Artwork, "creationMethod" | "aiMetadataHit" | "aiDetectionStatus">, contentKind: ExhibitionContentKind = "regular"): boolean {
  if (contentKind === "regular") return !isAiLabelled(artwork);
  return isAiLabelled(artwork) && artwork.aiDetectionStatus !== "prompt_mismatch";
}
