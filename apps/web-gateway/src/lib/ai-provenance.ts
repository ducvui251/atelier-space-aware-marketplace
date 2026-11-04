/**
 * Everything the gateway knows about whether an uploaded image is AI-generated:
 *  1. provenance markers written into the file by the generator (strong signal when present, says nothing when absent);
 *  2. the open-source detector's probability (weak signal, see services/ai-classification-service/src/detector.py);
 *  3. whether the artist's prompt describes the image (plausibility only).
 * Both service calls fail open: a missing or slow detector must never block an upload, the work is simply left
 * unscanned (`none`) for the backfill script. The label decision itself lives in @atelier/contracts `decideAiDetection`.
 */

export interface ProvenanceScan { metadataHit: boolean; source?: string }

/**
 * Text a generator leaves in the file. C2PA manifests and IPTC/XMP carry `digitalSourceType` as plain text, so a byte
 * search is enough; the bare presence of a C2PA manifest is NOT a marker (cameras and editors sign real photos too).
 * Names are long and specific on purpose: they must not occur by chance inside compressed pixel data.
 */
const MARKERS: readonly { needle: string; source: string }[] = [
  { needle: "trainedAlgorithmicMedia", source: "IPTC/C2PA digital source type: trained algorithmic media" },
  { needle: "compositeSynthetic", source: "IPTC/C2PA digital source type: composite synthetic" },
  { needle: "Made with Google AI", source: "Google AI" },
  { needle: "SynthID", source: "Google SynthID" },
  { needle: "Adobe Firefly", source: "Adobe Firefly" },
  { needle: "Stable Diffusion", source: "Stable Diffusion" },
  { needle: "Midjourney", source: "Midjourney" },
  { needle: "DALL-E", source: "DALL-E" },
  { needle: "DALL·E", source: "DALL-E" },
];

export function scanProvenance(bytes: Uint8Array): ProvenanceScan {
  const haystack = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (const { needle, source } of MARKERS) {
    // latin1 so a marker is matched byte-for-byte whatever the surrounding binary data is.
    if (haystack.includes(Buffer.from(needle, "latin1")) || haystack.includes(Buffer.from(needle, "utf8"))) return { metadataHit: true, source };
  }
  return { metadataHit: false };
}

export interface DetectorResult { score: number; model: string }
type Fetch = typeof fetch;

const detectorBase = () => process.env.AI_DETECTOR_URL?.replace(/\/$/, "");
const DETECTOR_TIMEOUT_MS = 10_000;

function imageForm(bytes: Uint8Array, mime: string): FormData {
  const form = new FormData();
  form.set("file", new Blob([bytes as BlobPart], { type: mime }), "artwork");
  return form;
}

/** P(AI-generated) from the detector service, or null when it is not configured, slow, or errors. */
export async function detectAi(bytes: Uint8Array, mime: string, fetcher: Fetch = fetch): Promise<DetectorResult | null> {
  const base = detectorBase();
  if (!base) return null;
  try {
    const response = await fetcher(`${base}/v1/detect-ai`, { method: "POST", body: imageForm(bytes, mime), signal: AbortSignal.timeout(DETECTOR_TIMEOUT_MS) });
    if (!response.ok) return null;
    const body = (await response.json()) as { aiProbability?: unknown; model?: unknown };
    if (typeof body.aiProbability !== "number" || body.aiProbability < 0 || body.aiProbability > 1) return null;
    return { score: body.aiProbability, model: typeof body.model === "string" ? body.model : "unknown" };
  } catch {
    return null;
  }
}

/** How well `prompt` describes the image (0-1, a rank against other descriptions), or null when the check could not run. */
export async function matchPrompt(bytes: Uint8Array, mime: string, prompt: string, distractors: string[] = [], fetcher: Fetch = fetch): Promise<number | null> {
  const base = detectorBase();
  if (!base || !prompt.trim()) return null;
  try {
    const form = imageForm(bytes, mime);
    form.set("prompt", prompt);
    if (distractors.length) form.set("distractors", distractors.join("\n"));
    const response = await fetcher(`${base}/v1/prompt-match`, { method: "POST", body: form, signal: AbortSignal.timeout(DETECTOR_TIMEOUT_MS) });
    if (!response.ok) return null;
    const body = (await response.json()) as { score?: unknown };
    return typeof body.score === "number" && body.score >= 0 && body.score <= 1 ? body.score : null;
  } catch {
    return null;
  }
}
