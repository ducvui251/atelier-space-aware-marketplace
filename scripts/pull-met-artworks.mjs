// Pulls real paintings (title, artist, medium, dimensions, image) from the
// Metropolitan Museum of Art Open Access API (no API key required, CC0
// license) and creates them as new artworks via artist-artwork-service's
// internal HTTP API, to enrich the marketplace with real art data instead
// of synthetic mock data.
//
// Uses the real POST /v1/artist-artwork/artworks + PATCH .../verification
// endpoints (not raw SQL) so the write goes through the normal creation
// path and publishes the ArtworkPublished outbox event that keeps
// catalog-discovery-service's read model (the one the public /artworks
// catalog actually queries, see artwork.client.ts's searchCatalogArtworks)
// in sync. A first attempt inserted rows directly via SQL; those never
// appeared in the catalog because no event was published — do not repeat
// that mistake.
//
// The Met API has no `price` field (museum collection, not for sale), so a
// price is assigned locally using the tiered logic documented in
// scripts/artwork-price-tiers.txt (see pickPrice() below).
//
// Usage: node scripts/pull-met-artworks.mjs [count | --all]
// --all scans every painting search page, partitioned by department to stay
// below the search API's 10,000-result window. Images are downloaded and
// validated as JPEGs in the host gateway's public/img/met-import directory.
// Requires: artist-artwork-service running and reachable (default
// http://localhost:4103), and ATELIER_INTERNAL_SERVICE_TOKEN set (read
// from .env if present).
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { parseEnv } from "node:util";
import { signActor } from "../packages/config/src/principal.ts";

// The Met API exposes subject keyword tags, not a computed palette or a
// machine-generated style classification. Only exact, reviewed source terms
// are copied into Atelier's filter vocabulary. In particular, do not derive a
// color from an image or a style from `medium`/`classification`.
const MET_STYLE_TAG_MAP = Object.freeze({
  abstraction: "Abstract",
  abstract: "Abstract",
  minimalism: "Minimal",
  minimal: "Minimal",
  impressionism: "Impressionist",
  expressionism: "Expressionist",
  surrealism: "Surrealist",
  cubism: "Cubist",
  realism: "Realist",
  "pop art": "Pop Art",
  photography: "Photography",
  architecture: "Architecture",
  organic: "Organic",
  gestural: "Gestural",
});

const MET_COLOR_TAG_MAP = Object.freeze({
  black: "Black",
  white: "White",
  grey: "Grey",
  gray: "Grey",
  red: "Red",
  blue: "Blue",
  green: "Green",
  yellow: "Yellow",
  orange: "Orange",
  purple: "Purple",
  brown: "Brown",
  pink: "Pink",
  gold: "Gold",
  silver: "Silver",
  ivory: "Ivory",
  "warm grey": "Warm Grey",
  "warm gray": "Warm Grey",
  sand: "Sand",
  terracotta: "Terracotta",
  charcoal: "Charcoal",
  ochre: "Ochre",
  ink: "Ink",
  stone: "Stone",
  "pale moss": "Pale Moss",
  vermilion: "Vermilion",
  bone: "Bone",
  concrete: "Concrete",
  sky: "Sky",
});

function normaliseMetTerm(value) {
  return typeof value === "string" ? value.trim().toLocaleLowerCase("en-US").replace(/\s+/g, " ") : "";
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

/**
 * Maps only exact Met `tags[].term` values that have an explicit Atelier
 * taxonomy mapping. Unmapped terms are returned to make omissions visible in
 * importer logs and backfill reports instead of silently pretending that the
 * source supplied a supported style or color.
 */
export function mapMetArtworkTags(object) {
  const sourceTerms = Array.isArray(object?.tags)
    ? object.tags.map((tag) => (typeof tag === "string" ? tag : tag?.term)).filter((term) => typeof term === "string")
    : [];
  const mappedSourceTerms = new Set();
  const style = unique(sourceTerms.map((term) => {
    const mapped = MET_STYLE_TAG_MAP[normaliseMetTerm(term)];
    if (mapped) mappedSourceTerms.add(normaliseMetTerm(term));
    return mapped;
  }));
  const dominantColors = unique(sourceTerms.map((term) => {
    const mapped = MET_COLOR_TAG_MAP[normaliseMetTerm(term)];
    if (mapped) mappedSourceTerms.add(normaliseMetTerm(term));
    return mapped;
  }));
  const unmappedTerms = unique(sourceTerms.filter((term) => !mappedSourceTerms.has(normaliseMetTerm(term))));

  return {
    style,
    dominantColors,
    sourceTerms: unique(sourceTerms.map((term) => term.trim()).filter(Boolean)),
    unmappedTerms,
  };
}

// Tracks Met object IDs already imported across runs (persisted locally, not
// committed) so re-running the script with a higher count pulls NEW
// paintings instead of re-fetching/duplicating the same ones.
const IMPORTED_IDS_FILE = new URL("../.met-imported-ids.json", import.meta.url);
function loadImportedIds() {
  if (!existsSync(IMPORTED_IDS_FILE)) return new Set();
  return new Set(JSON.parse(readFileSync(IMPORTED_IDS_FILE, "utf8")));
}
function saveImportedIds(set) {
  writeFileSync(IMPORTED_IDS_FILE, JSON.stringify([...set]));
}

// The object-id file alone is not a reliable dedupe source: an earlier run
// crashed before per-item persistence was added and created 50 artworks
// whose object IDs were never recorded, so re-running against the id file
// alone would recreate them a third time. image_url is exactly what this
// script writes into artwork_images and is unique per Met object (the
// "web-large" rendition path embeds the object's own asset filename), so
// checking the live DB for it catches duplicates the id file misses.
function loadExistingImageUrls() {
  const out = execFileSync(
    "docker",
    [
      "exec",
      process.env.POSTGRES_CONTAINER ?? "datn-postgres-1",
      "psql",
      "-U",
      process.env.POSTGRES_USER ?? "atelier",
      "-d",
      process.env.POSTGRES_DB ?? "atelier",
      "-t",
      "-A",
      "-c",
      "select image_url from artist_artwork.artwork_images where image_url like 'https://images.metmuseum.org/%';",
    ],
    { encoding: "utf8" },
  );
  return new Set(out.split("\n").map((s) => s.trim()).filter(Boolean));
}

function loadServiceToken() {
  if (process.env.ATELIER_INTERNAL_SERVICE_TOKEN) return process.env.ATELIER_INTERNAL_SERVICE_TOKEN;
  for (const name of [".env.local", ".env"]) {
    const file = new URL(`../${name}`, import.meta.url);
    if (!existsSync(file)) continue;
    const token = parseEnv(readFileSync(file, "utf8")).ATELIER_INTERNAL_SERVICE_TOKEN;
    if (token) return token;
  }
  throw new Error("ATELIER_INTERNAL_SERVICE_TOKEN not found in local environment files");
}

function loadImporterConfig() {
  return {
    serviceUrl: process.env.ARTIST_ARTWORK_URL ?? "http://localhost:4103",
    serviceToken: loadServiceToken(),
    targetCount: process.argv[2] === "--all" ? Infinity : Number(process.argv[2] ?? 20),
  };
}

// The 3 artist profiles seeded by every fresh migration run
// (0002_seed_catalog.sql) — the only ids guaranteed to exist on a brand new
// clone. Do not hardcode session-specific artist ids here: a fresh database
// won't have them, and artist_artwork.artworks.artist_id is a real foreign
// key, so createArtwork would just fail (caught and skipped per-object,
// but wastes a chunk of every run's attempts).
const ARTIST_IDS = [
  "00000000-0000-4000-8000-000000000001", // Lena Moreau
  "00000000-0000-4000-8000-000000000002", // Aki Tanaka
  "00000000-0000-4000-8000-000000000003", // Maria Wood
];

// Tiered pricing logic (documented in scripts/artwork-price-tiers.txt).
function pickPrice(medium, isHighlight) {
  const m = (medium ?? "").toLowerCase();
  let [min, max] = [300, 1000]; // default tier
  if (isHighlight && m.includes("oil")) [min, max] = [3000, 8000];
  else if (m.includes("oil") || m.includes("acrylic")) [min, max] = [1200, 3000];
  else if (m.includes("watercolor") || m.includes("tempera") || m.includes("gouache")) [min, max] = [500, 1200];
  else if (["drawing", "print", "engraving", "etching", "lithograph", "pastel", "charcoal", "ink"].some((k) => m.includes(k)))
    [min, max] = [150, 500];
  const raw = min + Math.random() * (max - min);
  return Math.round(raw / 10) * 10;
}

function pickOrientation(widthCm, heightCm) {
  if (Math.abs(widthCm - heightCm) < 2) return "square";
  return heightCm > widthCm ? "portrait" : "landscape";
}

function parseYear(objectDate) {
  const match = /\d{4}/.exec(objectDate ?? "");
  return match ? Number(match[0]) : undefined;
}

function extractDimensionsCm(measurements) {
  const overall = measurements?.find((m) => m.elementName === "Overall") ?? measurements?.[0];
  const w = overall?.elementMeasurements?.Width;
  const h = overall?.elementMeasurements?.Height;
  if (typeof w === "number" && typeof h === "number" && w > 0 && h > 0) return { widthCm: w, heightCm: h };
  return null;
}

// Met's API sits behind Imperva Incapsula bot-protection: hammering it
// (e.g. one request every 120ms for hundreds of requests) gets the whole
// IP blocked — every subsequent request, including unrelated ones like the
// search endpoint, silently returns 403 with an Incapsula `visid_incap_*`
// cookie. A first bulk-pull run treated "response not ok" as "skip this
// object" and kept looping through 4000+ candidates for ~10 minutes doing
// nothing once blocked, because 403 never threw. BlockedError makes that
// state fail loud instead: it's thrown out of fetchJson, deliberately NOT
// retried by withRetry (retrying into an active block just makes it
// worse/longer), and the top-level loop aborts the whole run on it instead
// of burning through the rest of the candidate list for no result.
class BlockedError extends Error {}

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (res.status === 403 || res.status === 429) {
    throw new BlockedError(`Met API returned ${res.status} for ${url} — likely bot-blocked (Incapsula). Stop and retry later.`);
  }
  if (!res.ok) throw new Error(`request failed: ${res.status} ${url}`);
  return res.json();
}

async function searchObjectIds() {
  const ids = new Set();
  const { departments } = await withRetry(() => fetchJson("https://collectionapi.metmuseum.org/public/collection/v1/departments"));
  for (const department of departments) {
  for (let offset = 0; ; offset += 500) {
    const data = await withRetry(() => fetchJson(`https://collectionapi.metmuseum.org/public/collection/v1.1/search?medium=Paintings&hasImages=true&q=painting&departmentId=${department.departmentId}&offset=${offset}&limit=500`));
    for (const id of data.objectIDs ?? []) ids.add(id);
    console.log(`Search ${department.displayName}: page ${offset}, ${data.total} matches, ${ids.size} unique candidates overall`);
    if (data.total > 10000) throw new Error(`Department exceeds search window: ${department.displayName}`);
    if (offset + 500 >= data.total || !data.objectIDs?.length) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  }
  return [...ids];
}

async function saveLocalImage(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Image download failed: ${response.status}`);
  const bytes = await sharp(Buffer.from(await response.arrayBuffer())).rotate().resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
  const filename = `${createHash("sha256").update(bytes).digest("hex")}.jpg`;
  const directory = new URL("../apps/web-gateway/public/img/met-import/", import.meta.url);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL(filename, directory), bytes);
  return `/img/met-import/${filename}`;
}

// Bulk pulls (thousands of objects) hit occasional transient network
// failures (DNS/connect timeouts) against the free public API — retry a
// few times with backoff instead of letting one hiccup kill a long run.
// BlockedError is deliberately NOT retried here (see above) — it propagates
// straight up so the caller can abort instead of digging the block deeper.
async function withRetry(fn, attempts = 4) {
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof BlockedError) throw err;
      if (i === attempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
}

async function fetchObject(id) {
  return withRetry(() => fetchJson(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`));
}

async function createArtwork(body, { serviceUrl, serviceToken }) {
  const res = await withRetry(() =>
    fetch(`${serviceUrl}/v1/artist-artwork/artworks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-service-token": serviceToken, "x-actor": signActor({ id: importArtists.get(body.artistId), artistId: body.artistId, role: "artist" }) },
      body: JSON.stringify(body),
    }),
  );
  if (!res.ok) throw new Error(`createArtwork failed: ${res.status} ${await res.text()}`);
  return res.json();
}

async function verifyArtwork(id, { serviceUrl, serviceToken }) {
  const res = await withRetry(() =>
    fetch(`${serviceUrl}/v1/artist-artwork/artworks/${id}/verification`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-service-token": serviceToken },
      body: JSON.stringify({ status: "verified", note: "Auto-verified: real artwork sourced from The Met Open Access API" }),
    }),
  );
  if (!res.ok) throw new Error(`verifyArtwork failed: ${res.status} ${await res.text()}`);
  return res.json();
}

const importArtists = new Map();

async function main() {
  const localEnv = parseEnv(readFileSync(new URL("../.env.local", import.meta.url), "utf8"));
  process.env.ATELIER_PRINCIPAL_SIGNING_SECRET ??= localEnv.ATELIER_PRINCIPAL_SIGNING_SECRET;
  const artistRows = execFileSync("docker", ["exec", process.env.POSTGRES_CONTAINER ?? "datn-postgres-1", "psql", "-U", "atelier", "-d", "atelier", "-t", "-A", "-F", "\t", "-c", `select id,user_id from artist_artwork.artist_profiles where verification_status='verified' and id in (${ARTIST_IDS.map(id => `'${id}'`).join(',')});`], { encoding: "utf8" });
  for (const row of artistRows.trim().split("\n").filter(Boolean)) { const [id, userId] = row.trim().split("\t"); importArtists.set(id, userId); }
  if (!importArtists.size) throw new Error("No verified seed artists available");
  const { serviceUrl, serviceToken, targetCount } = loadImporterConfig();
  const ids = await searchObjectIds();
  console.log(`Met search returned ${ids.length} candidate object IDs.`);

  const importedIds = loadImportedIds();
  const existingImageUrls = loadExistingImageUrls();
  console.log(`Found ${existingImageUrls.size} Met images already in the database (deduped against these too).`);
  let inserted = 0;
  let scanned = 0;
  let artistCursor = 0;
  let consecutiveFailures = 0;

  for (const id of ids) {
    if (inserted >= targetCount) break;
    if (importedIds.has(id)) continue;

    scanned += 1;
    let obj;
    try {
      obj = await fetchObject(id);
      consecutiveFailures = 0;
    } catch (err) {
      if (err instanceof BlockedError) {
        console.error(`ABORTING: ${err.message}`);
        console.error(`Created ${inserted} artworks before the block. Wait a while (Incapsula blocks are usually temporary) and re-run — already-imported objects are skipped automatically.`);
        break;
      }
      consecutiveFailures += 1;
      console.warn(`skipped object ${id}: ${err.message}`);
      if (consecutiveFailures >= 8) {
        console.error(`ABORTING: ${consecutiveFailures} consecutive object fetches failed — the API is likely unreachable or blocking us even without a 403.`);
        break;
      }
      continue;
    }
    // Be polite to the free public API (no key, shared rate limit) — a much
    // longer gap than the 120ms used in the first run, which triggered an
    // Incapsula bot-protection block after a few hundred requests.
    await new Promise((r) => setTimeout(r, 1500));

    // web-large is a much smaller, fast-loading rendition than the
    // multi-megabyte "original" primaryImage — the original consistently
    // hit Next.js's 7s image-optimization timeout (500 error) when fetched
    // from inside the Docker network.
    const imageUrl = obj?.primaryImageSmall;
    if (!obj || !imageUrl || !obj.isPublicDomain) continue;
    if (existingImageUrls.has(imageUrl)) {
      importedIds.add(id); // fill in the id-file gap so future runs skip it via the cheaper id check
      continue;
    }
    const dims = extractDimensionsCm(obj.measurements);
    if (!dims) continue; // skip artworks without parseable physical dimensions

    const title = obj.title?.trim() || "Untitled";
    const artistDisplay = obj.artistDisplayName?.trim() || "Unknown Artist";
    const medium = (obj.medium?.trim() || "Mixed media").slice(0, 100);
    const year = parseYear(obj.objectDate);
    const price = pickPrice(medium, Boolean(obj.isHighlight));
    const orientation = pickOrientation(dims.widthCm, dims.heightCm);
    const artistId = [...importArtists.keys()][artistCursor % importArtists.size];
    artistCursor += 1;
    const mappedTags = mapMetArtworkTags(obj);
    if (mappedTags.unmappedTerms.length > 0) {
      console.warn(`object ${id} has unmapped Met tags; leaving them out of Atelier filters: ${mappedTags.unmappedTerms.join(", ")}`);
    }
    if (mappedTags.sourceTerms.length === 0) {
      console.warn(`object ${id} has no Met subject tags; style and color fields remain empty.`);
    }

    const description = `${artistDisplay} — ${obj.objectDate ?? "date unknown"}. Sourced from The Metropolitan Museum of Art Open Access collection (public domain).`;

    // A single object's failure (after its own retries) must not kill a
    // run that's meant to process thousands of objects unattended.
    try {
      const localImageUrl = await withRetry(() => saveLocalImage(imageUrl));
      const created = await createArtwork({
        artistId,
        title,
        description,
        medium,
        imageUrl: localImageUrl,
        price,
        widthCm: dims.widthCm,
        heightCm: dims.heightCm,
        year,
        orientation,
        dominantColors: mappedTags.dominantColors,
        style: mappedTags.style,
      }, { serviceUrl, serviceToken });
      importedIds.add(id); // mark used even if verification below fails, so we never double-create this object
      existingImageUrls.add(imageUrl);
      saveImportedIds(importedIds);
      await verifyArtwork(created.id, { serviceUrl, serviceToken });
      inserted += 1;
      console.log(`[${inserted}/${targetCount}] ${title} (${medium}) — $${price} — ${orientation}`);
    } catch (err) {
      console.warn(`skipped object ${id} (${title}): ${err.message}`);
    }
  }

  console.log(`Done. Scanned ${scanned} new candidates, created and verified ${inserted} real artworks from the Met Open Access API.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
