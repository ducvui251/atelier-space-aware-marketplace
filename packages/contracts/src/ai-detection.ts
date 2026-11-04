import type { AiDetectionStatus, CreationMethod } from "./index.ts";

/**
 * The one rule for "this work belongs to the AI side": declared AI, a provenance
 * marker in the file, or detected/confirmed by the system - unless an admin cleared it.
 * AI-labelled works are display-only (never sold) and hang only in AI exhibitions.
 * The artist-artwork-service SQL twin of this lives in catalog-repository.ts (AI_LABELLED_SQL).
 */
export function isAiLabelled(artwork: { creationMethod?: CreationMethod; aiMetadataHit?: boolean; aiDetectionStatus?: AiDetectionStatus }): boolean {
  const status = artwork.aiDetectionStatus ?? "none";
  if (status === "cleared") return false;
  return artwork.creationMethod === "ai_generated" || artwork.aiMetadataHit === true || status === "detected" || status === "disputed" || status === "confirmed_ai";
}

/**
 * The "Made with AI" tab on /artworks: everything AI-labelled, plus works the artist declared as AI-assisted
 * (those are for sale, so they are not "AI-labelled", but they are still not "Original works").
 */
export function isMadeWithAi(artwork: { creationMethod?: CreationMethod; aiMetadataHit?: boolean; aiDetectionStatus?: AiDetectionStatus }): boolean {
  return isAiLabelled(artwork) || artwork.creationMethod === "ai_assisted";
}

/** Defaults; both are re-tuned from the evaluation set and overridable by env in the services that call `decideAiDetection`. */
export const DEFAULT_AI_DETECT_THRESHOLD = 0.8;
export const DEFAULT_AI_PROMPT_MATCH_THRESHOLD = 0.6;

export interface AiDetectionInput {
  creationMethod: CreationMethod;
  /** A provenance marker (C2PA / IPTC DigitalSourceType / generator name) was found in the file itself. */
  metadataHit?: boolean;
  /** Detector probability 0-1; undefined when the detector was unavailable. */
  score?: number;
  /** How well the artist's prompt describes the image 0-1; undefined when not checked. */
  promptScore?: number;
  threshold?: number;
  promptThreshold?: number;
}

/**
 * The status a new or re-checked work starts with. Never returns `disputed`, `confirmed_ai`
 * or `cleared`: those are set only by an artist dispute and an admin decision.
 *
 *  declared AI + prompt does not match  -> prompt_mismatch (admin looks before it is hung)
 *  declared AI                          -> clean
 *  declared human + metadata marker     -> detected
 *  declared human + score >= threshold  -> detected
 *  declared human, scored below         -> clean
 *  nothing could be checked             -> none (the backfill script rescans later)
 */
export function decideAiDetection(input: AiDetectionInput): AiDetectionStatus {
  const threshold = input.threshold ?? DEFAULT_AI_DETECT_THRESHOLD;
  const promptThreshold = input.promptThreshold ?? DEFAULT_AI_PROMPT_MATCH_THRESHOLD;
  if (input.creationMethod === "ai_generated") {
    return input.promptScore !== undefined && input.promptScore < promptThreshold ? "prompt_mismatch" : "clean";
  }
  if (input.metadataHit) return "detected";
  if (input.score === undefined) return "none";
  return input.score >= threshold ? "detected" : "clean";
}
