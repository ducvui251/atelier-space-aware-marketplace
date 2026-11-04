// Scans artworks that have not been checked for AI (status "none": uploaded while the detector was down, or before
// this feature) and prints the SQL that stores the result in artist_artwork.artworks.
//
// Run inside a container that can reach the detector and the images (the web gateway):
//   node ai-provenance.mjs < artworks.tsv > ai.sql
// Input, one artwork per line, tab separated: id, image url or /img path, declared creation method.
// Only "human" and "ai_assisted" works are scored: a declared AI work needs no detection.
// Works whose image or detector answer is unavailable are left alone (no SQL), so the script is safe to re-run.
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";

const IMAGE_ROOT = process.env.IMAGE_ROOT ?? "/app/apps/web-gateway/public";
const DETECTOR_URL = (process.env.AI_DETECTOR_URL ?? "http://ai-classification-service:4109").replace(/\/$/, "");
// Keep in step with DEFAULT_AI_DETECT_THRESHOLD in packages/contracts/src/ai-detection.ts.
const THRESHOLD = Number(process.env.AI_DETECT_THRESHOLD ?? 0.8);

/** Same rule as decideAiDetection for a work that was never scanned: declared human or AI-assisted, so only the score matters. */
export function statusForScore(score, threshold = THRESHOLD) {
  return score >= threshold ? "detected" : "clean";
}

const sql = (value) => `'${String(value).replaceAll("'", "''")}'`;

/** One update, or null when there is nothing to store. Never touches a work an admin or artist already acted on. */
export function updateFor(id, score, model, threshold = THRESHOLD) {
  if (!/^[0-9a-f-]{36}$/i.test(id) || !Number.isFinite(score) || score < 0 || score > 1) return null;
  return `update artist_artwork.artworks set ai_score = ${score.toFixed(3)}, ai_model = ${sql(model)}, ai_detection_status = ${sql(statusForScore(score, threshold))} where id = '${id}' and ai_detection_status = 'none';`;
}

async function readImage(image) {
  if (image.startsWith("http")) {
    const response = await fetch(image, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`image ${response.status}`);
    return { bytes: new Uint8Array(await response.arrayBuffer()), mime: response.headers.get("content-type")?.split(";")[0] ?? "image/jpeg" };
  }
  const file = join(IMAGE_ROOT, image);
  if (!existsSync(file)) throw new Error("image file missing");
  return { bytes: new Uint8Array(readFileSync(file)), mime: file.endsWith(".png") ? "image/png" : "image/jpeg" };
}

async function detect({ bytes, mime }) {
  const form = new FormData();
  form.set("file", new Blob([bytes], { type: mime }), "artwork");
  const response = await fetch(`${DETECTOR_URL}/v1/detect-ai`, { method: "POST", body: form, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`detector ${response.status}`);
  const body = await response.json();
  return { score: body.aiProbability, model: body.model ?? "unknown" };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll("\\", "/").split("/").pop())) {
  const out = ["begin;"];
  let read = 0, scored = 0, detected = 0, skipped = 0;
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    const [id, image = "", method = "human"] = line.split("\t");
    read++;
    if (!image || method === "ai_generated") { skipped++; continue; }
    try {
      const { score, model } = await detect(await readImage(image));
      const statement = updateFor(id, score, model);
      if (!statement) { skipped++; continue; }
      out.push(statement);
      scored++;
      if (statusForScore(score) === "detected") detected++;
    } catch (error) {
      skipped++;
      console.error(`skipped ${id}: ${error instanceof Error ? error.message : error}`);
    }
  }
  out.push("commit;");
  console.log(out.join("\n"));
  console.error(`read ${read}, scored ${scored} (${detected} detected as AI), skipped ${skipped}`);
}
