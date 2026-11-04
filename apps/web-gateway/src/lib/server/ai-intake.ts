import { matchPrompt } from "../ai-provenance";
import { verifyDetection } from "./ai-detection-token";

/** Detector results a browser must never be able to set; only the signed upload token may supply them. */
const SERVER_ONLY_FIELDS = ["aiMetadataHit", "aiScore", "aiModel", "aiPromptScore", "phash"] as const;
const IMAGE_FETCH_TIMEOUT_MS = 10_000;
const IMAGE_FETCH_MAX_BYTES = 8_000_000;

export interface AiIntakeDeps {
  verify?: typeof verifyDetection;
  match?: typeof matchPrompt;
  fetchImage?: (url: string) => Promise<{ bytes: Uint8Array; mime: string } | null>;
}

async function defaultFetchImage(url: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(IMAGE_FETCH_TIMEOUT_MS) });
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > IMAGE_FETCH_MAX_BYTES) return null;
    return { bytes, mime: response.headers.get("content-type")?.split(";")[0] ?? "image/jpeg" };
  } catch {
    return null;
  }
}

/**
 * Prepares an artist's create/update body for artist-artwork-service:
 *  - removes every detector field the browser sent;
 *  - takes the real ones from the signed upload token, but only when the token was issued for this very image;
 *  - for an AI-generated work with a prompt, scores how well the prompt describes the image (fails open to "unchecked").
 *
 * `trustedImageUrl` is the already-stored URL of the artwork being edited, so a prompt-only edit can be re-checked
 * without a new upload. A URL the browser merely typed is never fetched: only a URL inside a valid token or the stored one.
 */
export async function applyAiIntake(
  body: Record<string, unknown>,
  context: { trustedImageUrl?: string; existingMethod?: string; existingPrompt?: string } = {},
  deps: AiIntakeDeps = {},
): Promise<Record<string, unknown>> {
  const verify = deps.verify ?? verifyDetection;
  const match = deps.match ?? matchPrompt;
  const fetchImage = deps.fetchImage ?? defaultFetchImage;

  const { detectionToken, ...rest } = body;
  const next: Record<string, unknown> = { ...rest };
  for (const field of SERVER_ONLY_FIELDS) delete next[field];

  const claim = verify(detectionToken);
  const imageUrl = typeof next.imageUrl === "string" ? next.imageUrl : undefined;
  const claimMatches = claim !== null && imageUrl !== undefined && claim.imageUrl === imageUrl;
  if (claimMatches) {
    next.aiMetadataHit = claim.aiMetadataHit;
    if (claim.aiScore !== undefined) next.aiScore = claim.aiScore;
    if (claim.aiModel !== undefined) next.aiModel = claim.aiModel;
    if (claim.phash !== undefined) next.phash = claim.phash;
  }

  const method = typeof next.creationMethod === "string" ? next.creationMethod : context.existingMethod;
  const prompt = typeof next.aiPrompt === "string" ? next.aiPrompt : context.existingPrompt;
  const promptChanged = typeof next.aiPrompt === "string";
  // Only fetch a URL we can vouch for: the one in the valid token, or the artwork's own stored one.
  const storedIsCurrent = context.trustedImageUrl !== undefined && (imageUrl === undefined || imageUrl === context.trustedImageUrl);
  const imageToCheck = claimMatches ? imageUrl : storedIsCurrent ? context.trustedImageUrl : undefined;
  // Re-check when the image is new or the prompt was rewritten; an edit that touches neither keeps its earlier score.
  if (method === "ai_generated" && prompt?.trim() && imageToCheck && (claimMatches || promptChanged)) {
    const image = await fetchImage(imageToCheck);
    if (image) {
      const score = await match(image.bytes, image.mime, prompt);
      if (score !== null) next.aiPromptScore = score;
    }
  }
  return next;
}
