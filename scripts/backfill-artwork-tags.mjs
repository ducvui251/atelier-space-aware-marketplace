#!/usr/bin/env node

import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { mapMetArtworkTags } from "./pull-met-artworks.mjs";

export const BACKFILL_VERSION = 1;
export const DEFAULT_BATCH_SIZE = 100;
export const DEFAULT_SERVICE_URL = "http://localhost:4103";
export const DEFAULT_MET_API_URL = "https://collectionapi.metmuseum.org/public/collection/v1";

const TAG_FIELDS = ["style", "dominantColors"];
const MET_IMAGE_HOST = "images.metmuseum.org";
const CLEVELAND_IMAGE_HOST = "openaccess-cdn.clevelandart.org";

export class BackfillError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "BackfillError";
    this.code = code;
  }
}

function uniqueStrings(values) {
  return [...new Set(values.filter((value) => typeof value === "string").map((value) => value.trim()).filter(Boolean))];
}

export function normaliseTagValues(value) {
  return Array.isArray(value) ? uniqueStrings(value) : [];
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function sourceTagsForReport(sourceTags) {
  return {
    style: normaliseTagValues(sourceTags?.style),
    dominantColors: normaliseTagValues(sourceTags?.dominantColors),
    sourceTerms: normaliseTagValues(sourceTags?.sourceTerms),
    unmappedTerms: normaliseTagValues(sourceTags?.unmappedTerms),
  };
}

/**
 * Builds a patch without ever replacing a non-empty persisted field. A
 * non-empty value is treated as protected manual metadata because the current
 * schema has no ownership/provenance bit per tag.
 */
export function buildMissingTagPatch(artwork, sourceTags) {
  const before = {
    style: normaliseTagValues(artwork?.style),
    dominantColors: normaliseTagValues(artwork?.dominantColors),
  };
  const source = sourceTagsForReport(sourceTags);
  const patch = {};

  if (before.style.length === 0 && source.style.length > 0) patch.style = source.style;
  if (before.dominantColors.length === 0 && source.dominantColors.length > 0) patch.dominantColors = source.dominantColors;

  const after = {
    style: patch.style ?? before.style,
    dominantColors: patch.dominantColors ?? before.dominantColors,
  };
  const missingFields = TAG_FIELDS.filter((field) => before[field].length === 0);
  const unresolvedFields = missingFields.filter((field) => !patch[field]);

  return { before, after, patch, missingFields, unresolvedFields, source };
}

export function tagCoverage(artworks) {
  const total = artworks.length;
  const stylesPresent = artworks.filter((artwork) => normaliseTagValues(artwork.style).length > 0).length;
  const colorsPresent = artworks.filter((artwork) => normaliseTagValues(artwork.dominantColors).length > 0).length;
  const complete = artworks.filter((artwork) => normaliseTagValues(artwork.style).length > 0 && normaliseTagValues(artwork.dominantColors).length > 0).length;
  return {
    total,
    stylesPresent,
    colorsPresent,
    complete,
    missingStyles: total - stylesPresent,
    missingColors: total - colorsPresent,
  };
}

function normaliseArtworkList(value) {
  const items = Array.isArray(value) ? value : value?.items;
  if (!Array.isArray(items)) throw new BackfillError("INVALID_ARTWORK_LIST", "Artwork input must be an array or an object with an items array.");
  return items.map((artwork, index) => {
    if (!artwork || typeof artwork.id !== "string" || artwork.id.trim() === "") {
      throw new BackfillError("INVALID_ARTWORK", `Artwork at index ${index} has no usable id.`);
    }
    return { ...artwork, id: artwork.id.trim() };
  });
}

function canonicalSource(value) {
  const source = typeof value === "string" ? value.trim().toLocaleLowerCase("en-US") : "";
  if (["met", "metmuseum", "metropolitan", "metropolitan museum of art", "metropolitan-museum-of-art"].includes(source)) return "met";
  if (["cleveland", "clevelandart", "cleveland museum of art", "cleveland-museum-of-art"].includes(source)) return "cleveland";
  return source || "unknown";
}

function normaliseMetObjectId(value) {
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text)) return null;
  const objectId = Number(text);
  return Number.isSafeInteger(objectId) && objectId > 0 ? objectId : null;
}

/**
 * Accepts the explicit manifest shape `{ items: [{ artworkId, source,
 * objectId }] }` and an equivalent array. A keyed object is also accepted for
 * operators who already have an artwork-id keyed export.
 */
export function normaliseProvenanceManifest(value) {
  let entries;
  if (Array.isArray(value)) entries = value;
  else if (Array.isArray(value?.items)) entries = value.items;
  else if (Array.isArray(value?.artworks)) entries = value.artworks;
  else if (value && typeof value === "object") {
    entries = Object.entries(value).map(([artworkId, entry]) => ({ artworkId, ...(entry && typeof entry === "object" ? entry : {}) }));
  } else {
    throw new BackfillError("INVALID_PROVENANCE_MANIFEST", "Provenance manifest must be an array, { items }, { artworks }, or an artwork-id keyed object.");
  }

  const byArtworkId = new Map();
  const issues = [];
  for (const [index, entry] of entries.entries()) {
    const artworkId = typeof entry?.artworkId === "string" ? entry.artworkId.trim() : "";
    const source = canonicalSource(entry?.source);
    const objectId = normaliseMetObjectId(entry?.objectId ?? entry?.sourceId);
    if (!artworkId) {
      issues.push({ index, code: "MISSING_ARTWORK_ID", message: "Manifest entry has no artworkId." });
      continue;
    }
    if (byArtworkId.has(artworkId)) {
      issues.push({ index, artworkId, code: "DUPLICATE_ARTWORK_ID", message: `Manifest contains more than one entry for ${artworkId}.` });
      continue;
    }
    byArtworkId.set(artworkId, { artworkId, source, objectId });
  }
  return { byArtworkId, issues };
}

export function sourceHintForArtwork(artwork) {
  const imageUrl = typeof artwork?.imageUrl === "string" ? artwork.imageUrl : "";
  const description = typeof artwork?.description === "string" ? artwork.description : "";
  if (imageUrl.includes(MET_IMAGE_HOST) || /metropolitan museum of art open access/i.test(description)) return "met";
  if (imageUrl.includes(CLEVELAND_IMAGE_HOST) || /cleveland museum of art/i.test(description)) return "cleveland";
  return "unknown";
}

function explicitArtworkProvenance(artwork) {
  const nested = artwork?.provenance && typeof artwork.provenance === "object" ? artwork.provenance : null;
  const source = artwork?.source ?? nested?.source;
  const objectId = artwork?.sourceObjectId ?? artwork?.objectId ?? nested?.objectId ?? nested?.sourceId;
  if (source === undefined && objectId === undefined) return null;
  return { artworkId: artwork.id, source: canonicalSource(source), objectId: normaliseMetObjectId(objectId) };
}

export function resolveArtworkProvenance(artwork, provenanceByArtworkId = new Map()) {
  const explicit = provenanceByArtworkId.get(artwork.id) ?? explicitArtworkProvenance(artwork);
  const source = explicit?.source ?? sourceHintForArtwork(artwork);
  if (source !== "met") {
    if (source === "cleveland") {
      return { blocked: true, code: "UNSUPPORTED_SOURCE", source, message: `Artwork ${artwork.id} is marked as Cleveland provenance; no Cleveland source adapter is implemented.` };
    }
    return { blocked: true, code: "MISSING_PROVENANCE", source: "unknown", message: `Artwork ${artwork.id} has no explicit supported source/object ID provenance.` };
  }

  const objectId = explicit?.objectId;
  if (!objectId) {
    return {
      blocked: true,
      code: "MET_OBJECT_ID_MISSING",
      source,
      message: `Artwork ${artwork.id} has Met evidence but no persisted Met object ID; provide a provenance manifest instead of guessing from the image URL.`,
    };
  }
  return { blocked: false, source, objectId };
}

function fingerprint(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function candidateFingerprintInput(artworks) {
  return artworks
    .filter((artwork) => normaliseTagValues(artwork.style).length === 0 || normaliseTagValues(artwork.dominantColors).length === 0)
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((artwork) => ({ id: artwork.id, style: normaliseTagValues(artwork.style), dominantColors: normaliseTagValues(artwork.dominantColors) }));
}

async function writeJsonAtomic(filePath, value) {
  const target = resolve(filePath);
  await mkdir(dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  try {
    await rename(temporary, target);
  } catch (error) {
    if (error?.code !== "EEXIST" && error?.code !== "EPERM") throw error;
    await unlink(target).catch(() => {});
    await rename(temporary, target);
  }
}

async function readJsonFile(filePath, code) {
  try {
    return JSON.parse(await readFile(resolve(filePath), "utf8"));
  } catch (error) {
    throw new BackfillError(code, `Could not read JSON file ${filePath}: ${error.message}`);
  }
}

async function loadCheckpoint(filePath, inputFingerprint, candidateIds, resume) {
  if (!filePath) {
    if (resume) throw new BackfillError("CHECKPOINT_REQUIRED", "--resume requires --checkpoint.");
    return null;
  }
  const target = resolve(filePath);
  const exists = existsSync(target);
  if (!exists && resume) throw new BackfillError("CHECKPOINT_NOT_FOUND", `Cannot resume: checkpoint ${filePath} does not exist.`);
  if (exists && !resume) throw new BackfillError("CHECKPOINT_EXISTS", `Checkpoint ${filePath} already exists; pass --resume or choose a new path.`);
  if (!exists) {
    return {
      version: BACKFILL_VERSION,
      inputFingerprint,
      candidateIds,
      completed: {},
      attempts: {},
      createdAt: new Date().toISOString(),
    };
  }

  const checkpoint = await readJsonFile(filePath, "INVALID_CHECKPOINT");
  if (checkpoint?.version !== BACKFILL_VERSION || checkpoint.inputFingerprint !== inputFingerprint || JSON.stringify(checkpoint.candidateIds) !== JSON.stringify(candidateIds)) {
    throw new BackfillError("CHECKPOINT_INPUT_CHANGED", "Checkpoint input does not match the current artwork snapshot; use a new checkpoint after reviewing the before/after report.");
  }
  return {
    ...checkpoint,
    completed: checkpoint.completed && typeof checkpoint.completed === "object" ? checkpoint.completed : {},
    attempts: checkpoint.attempts && typeof checkpoint.attempts === "object" ? checkpoint.attempts : {},
  };
}

async function fetchJson(url, { fetchImpl = globalThis.fetch, headers = {}, timeoutMs = 3000 } = {}) {
  if (typeof fetchImpl !== "function") throw new BackfillError("FETCH_UNAVAILABLE", "No fetch implementation is available.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { headers, signal: controller.signal });
    if (!response.ok) throw new BackfillError("HTTP_ERROR", `Request failed with HTTP ${response.status}.`);
    return await response.json();
  } catch (error) {
    if (error instanceof BackfillError) throw error;
    if (error?.name === "AbortError") throw new BackfillError("TIMEOUT", `Request timed out after ${timeoutMs}ms.`);
    throw new BackfillError("FETCH_ERROR", error.message);
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchPersistedArtworks({ serviceUrl = DEFAULT_SERVICE_URL, serviceToken, fetchImpl = globalThis.fetch, timeoutMs = 3000, correlationId = randomUUID() } = {}) {
  const payload = await fetchJson(`${serviceUrl.replace(/\/$/, "")}/v1/artist-artwork/artworks?status=all`, {
    fetchImpl,
    timeoutMs,
    headers: {
      accept: "application/json",
      "x-service-token": serviceToken ?? "",
      "x-correlation-id": correlationId,
    },
  });
  return normaliseArtworkList(payload);
}

export async function fetchMetObject(objectId, { apiUrl = DEFAULT_MET_API_URL, fetchImpl = globalThis.fetch, timeoutMs = 10000, correlationId = randomUUID() } = {}) {
  const payload = await fetchJson(`${apiUrl.replace(/\/$/, "")}/objects/${objectId}`, {
    fetchImpl,
    timeoutMs,
    headers: { accept: "application/json", "x-correlation-id": correlationId },
  });
  if (String(payload?.objectID ?? "") !== String(objectId)) throw new BackfillError("SOURCE_ID_MISMATCH", `Met response did not contain object ID ${objectId}.`);
  return payload;
}

function normaliseMetCache(value) {
  const records = Array.isArray(value) ? value : value?.items ?? value?.objects;
  if (Array.isArray(records)) return new Map(records.filter((record) => record?.objectID).map((record) => [String(record.objectID), record]));
  if (value && typeof value === "object") return new Map(Object.entries(value).map(([objectId, record]) => [String(objectId), record]));
  throw new BackfillError("INVALID_MET_CACHE", "Met cache must be an array, { items }, { objects }, or an object keyed by objectID.");
}

function protectedMetadataUnchanged(before, after) {
  return TAG_FIELDS.every((field) => before[field].length === 0 || JSON.stringify(before[field]) === JSON.stringify(normaliseTagValues(after?.[field])));
}

function summaryForRows(rows) {
  const counts = { planned: 0, applied: 0, blocked: 0, error: 0 };
  for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1;
  return counts;
}

/**
 * Runs one bounded batch. `applyUpdate` is deliberately injected: the current
 * service has no safe metadata-only mutation endpoint, so the CLI refuses
 * --apply while tests can still prove retry/idempotency semantics with a
 * memory-only adapter.
 */
export async function runTagBackfill({
  artworks,
  provenanceByArtworkId = new Map(),
  batchSize = DEFAULT_BATCH_SIZE,
  checkpointPath,
  resume = false,
  apply = false,
  applyUpdate,
  fetchSourceObject = (objectId) => fetchMetObject(objectId),
  now = () => new Date().toISOString(),
} = {}) {
  if (!Array.isArray(artworks)) throw new BackfillError("INVALID_ARTWORK_LIST", "artworks must be an array.");
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new BackfillError("INVALID_BATCH_SIZE", "batchSize must be a positive integer.");
  if (apply && typeof applyUpdate !== "function") throw new BackfillError("APPLY_BLOCKED", "--apply is blocked: Artist & Artwork needs a metadata-only mutation endpoint that preserves verification and publishes the Catalog update event.");

  const normalisedArtworks = normaliseArtworkList(artworks);
  const candidates = normalisedArtworks.filter((artwork) => normaliseTagValues(artwork.style).length === 0 || normaliseTagValues(artwork.dominantColors).length === 0).sort((left, right) => left.id.localeCompare(right.id));
  const candidateIds = candidates.map((artwork) => artwork.id);
  const inputFingerprint = fingerprint(candidateFingerprintInput(normalisedArtworks));
  const checkpoint = await loadCheckpoint(checkpointPath, inputFingerprint, candidateIds, resume);
  const completed = new Set(Object.keys(checkpoint?.completed ?? {}));
  const pending = candidates.filter((artwork) => !completed.has(artwork.id));
  const batch = pending.slice(0, batchSize);
  const projectedArtworks = normalisedArtworks.map(clone);
  const rows = [];

  for (const artwork of batch) {
    if (checkpoint) checkpoint.attempts[artwork.id] = (checkpoint.attempts[artwork.id] ?? 0) + 1;
    const provenance = resolveArtworkProvenance(artwork, provenanceByArtworkId);
    if (provenance.blocked) {
      rows.push({ id: artwork.id, title: artwork.title, status: "blocked", code: provenance.code, message: provenance.message, source: provenance.source, before: buildMissingTagPatch(artwork, {}).before, patch: {}, after: buildMissingTagPatch(artwork, {}).after });
      continue;
    }

    try {
      const sourceObject = await fetchSourceObject(provenance.objectId);
      const sourceTags = mapMetArtworkTags(sourceObject);
      const plan = buildMissingTagPatch(artwork, sourceTags);
      if (Object.keys(plan.patch).length === 0) {
        const code = plan.source.sourceTerms.length === 0 ? "NO_AUTHORITATIVE_TAGS" : "NO_SUPPORTED_TAXONOMY";
        rows.push({ id: artwork.id, title: artwork.title, status: "blocked", code, message: `Met object ${provenance.objectId} supplied no supported value for the missing tag fields.`, source: provenance.source, objectId: provenance.objectId, before: plan.before, patch: {}, after: plan.after, sourceTags: plan.source });
        continue;
      }

      let after = plan.after;
      let status = "planned";
      if (apply) {
        const updated = await applyUpdate(artwork.id, clone(plan.patch), { source: provenance.source, objectId: provenance.objectId, sourceObject });
        if (updated && !protectedMetadataUnchanged(plan.before, updated)) throw new BackfillError("PROTECTED_METADATA_CHANGED", `Update response changed protected metadata for artwork ${artwork.id}.`);
        after = updated ? { style: normaliseTagValues(updated.style ?? plan.after.style), dominantColors: normaliseTagValues(updated.dominantColors ?? plan.after.dominantColors) } : plan.after;
        status = "applied";
        if (checkpoint) checkpoint.completed[artwork.id] = { status, at: now() };
      }
      const projected = projectedArtworks.find((item) => item.id === artwork.id);
      if (projected) Object.assign(projected, after);
      rows.push({ id: artwork.id, title: artwork.title, status, code: plan.unresolvedFields.length ? "PARTIAL_SOURCE_METADATA" : undefined, message: plan.unresolvedFields.length ? `Only some missing fields had supported source metadata: ${plan.unresolvedFields.join(", ")}.` : undefined, source: provenance.source, objectId: provenance.objectId, before: plan.before, patch: plan.patch, after, sourceTags: plan.source });
    } catch (error) {
      rows.push({ id: artwork.id, title: artwork.title, status: "error", code: error.code ?? "BACKFILL_ERROR", message: error.message, source: provenance.source, objectId: provenance.objectId, before: buildMissingTagPatch(artwork, {}).before, patch: {}, after: buildMissingTagPatch(artwork, {}).after });
    }
  }

  if (checkpoint) {
    checkpoint.updatedAt = now();
    checkpoint.lastRun = { rows: rows.map(({ id, status, code }) => ({ id, status, code })) };
    await writeJsonAtomic(checkpointPath, checkpoint);
  }

  const summary = summaryForRows(rows);
  const report = {
    reportVersion: BACKFILL_VERSION,
    generatedAt: now(),
    mode: apply ? "apply" : "dry-run",
    applied: apply,
    input: { totalArtworks: normalisedArtworks.length, candidateCount: candidates.length, batchSize, inputFingerprint },
    before: tagCoverage(normalisedArtworks),
    after: tagCoverage(projectedArtworks),
    afterScope: apply ? "responses returned by the metadata updater" : "projection for this batch only; database was not changed",
    summary: { ...summary, batchCount: rows.length, pendingNextRun: candidates.filter((artwork) => !checkpoint?.completed?.[artwork.id]).length },
    rows,
    blockers: rows.filter((row) => row.status === "blocked").map(({ id, code, message }) => ({ id, code, message })),
    checkpoint: checkpoint ? { path: resolve(checkpointPath), resumeRequired: true } : null,
  };
  return { report, checkpoint };
}

export function loadServiceToken(envFile = new URL("../.env", import.meta.url)) {
  if (process.env.ATELIER_INTERNAL_SERVICE_TOKEN) return process.env.ATELIER_INTERNAL_SERVICE_TOKEN;
  try {
    const env = readFileSync(envFile, "utf8");
    const match = env.match(/^ATELIER_INTERNAL_SERVICE_TOKEN=(.+)$/m);
    if (match) return match[1].trim();
  } catch {
    // The caller gets a stable configuration error below.
  }
  throw new BackfillError("SERVICE_TOKEN_MISSING", "ATELIER_INTERNAL_SERVICE_TOKEN is required when reading the service.");
}

function requiredArgument(argv, index, option) {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) throw new BackfillError("INVALID_ARGUMENT", `${option} requires a value.`);
  return value;
}

export function parseArguments(argv) {
  const result = { apply: false, dryRun: true, resume: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--help" || argument === "-h") result.help = true;
    else if (argument === "--apply") { result.apply = true; result.dryRun = false; }
    else if (argument === "--dry-run") { result.apply = false; result.dryRun = true; }
    else if (argument === "--resume") result.resume = true;
    else if (["--input", "--manifest", "--met-cache", "--checkpoint", "--report", "--service-url", "--met-api-url"].includes(argument)) {
      result[argument.slice(2).replaceAll("-", "_")] = requiredArgument(argv, index, argument);
      index += 1;
    } else if (argument === "--batch-size") {
      const value = requiredArgument(argv, index, argument);
      result.batchSize = Number(value);
      index += 1;
    } else if (argument) throw new BackfillError("INVALID_ARGUMENT", `Unknown argument ${argument}.`);
  }
  if (result.apply && result.dryRun) throw new BackfillError("INVALID_ARGUMENT", "Choose either --dry-run or --apply.");
  if (result.batchSize !== undefined && (!Number.isInteger(result.batchSize) || result.batchSize < 1)) throw new BackfillError("INVALID_BATCH_SIZE", "--batch-size must be a positive integer.");
  return result;
}

function helpText() {
  return [
    "Audit/backfill missing artwork style/color fields from explicit Met provenance.",
    "",
    "Usage: node scripts/backfill-artwork-tags.mjs [options]",
    "  --dry-run                 default; never mutates service data",
    "  --apply                   guarded and currently refused until metadata-only service contract exists",
    "  --input <file>            JSON artwork snapshot; otherwise read Artist & Artwork over HTTP",
    "  --manifest <file>         { items: [{ artworkId, source: \"met\", objectId }] }",
    "  --met-cache <file>        JSON Met object cache for offline audit/tests",
    "  --batch-size <n>          maximum uncompleted candidates per run (default 100)",
    "  --checkpoint <file>       durable checkpoint; use --resume for the next batch",
    "  --resume                  resume the exact candidate snapshot",
    "  --report <file>           write the before/after JSON report",
    "  --service-url <url>       Artist & Artwork base URL",
    "  --met-api-url <url>       Met API base URL",
  ].join("\n");
}

async function main() {
  const args = parseArguments(process.argv.slice(2));
  if (args.help) {
    console.log(helpText());
    return;
  }
  if (args.apply) throw new BackfillError("APPLY_BLOCKED", "Refusing --apply: no safe metadata-only Artist & Artwork mutation contract is available. Run --dry-run and hand the report to the coordinator.");

  const artworks = args.input ? await readJsonFile(args.input, "INVALID_ARTWORK_INPUT") : await fetchPersistedArtworks({ serviceUrl: args.service_url ?? DEFAULT_SERVICE_URL, serviceToken: loadServiceToken() });
  const manifest = args.manifest ? normaliseProvenanceManifest(await readJsonFile(args.manifest, "INVALID_PROVENANCE_MANIFEST")) : { byArtworkId: new Map(), issues: [] };
  if (manifest.issues.length > 0) console.warn(JSON.stringify({ provenanceManifestIssues: manifest.issues }));
  const cache = args.met_cache ? normaliseMetCache(await readJsonFile(args.met_cache, "INVALID_MET_CACHE")) : new Map();
  const sourceFetcher = async (objectId) => cache.get(String(objectId)) ?? fetchMetObject(objectId, { apiUrl: args.met_api_url ?? DEFAULT_MET_API_URL });
  const result = await runTagBackfill({
    artworks: normaliseArtworkList(artworks),
    provenanceByArtworkId: manifest.byArtworkId,
    batchSize: args.batchSize ?? DEFAULT_BATCH_SIZE,
    checkpointPath: args.checkpoint,
    resume: args.resume,
    fetchSourceObject: sourceFetcher,
  });
  if (args.report) await writeJsonAtomic(args.report, result.report);
  console.log(JSON.stringify(result.report, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`${error.code ?? "BACKFILL_ERROR"}: ${error.message}`);
    process.exitCode = 2;
  });
}
