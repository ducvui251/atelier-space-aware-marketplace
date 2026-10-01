// Moves artwork images that currently hotlink to external CDNs
// (images.metmuseum.org, openaccess-cdn.clevelandart.org — the two hosts
// scripts/pull-met-artworks.mjs writes) into a self-hosted copy served by
// web-gateway's own /img/ static convention, backed by the
// atelier-artwork-images Docker volume (docker-compose.yml). This removes
// the dependency on those museums' CDNs staying up/unblocked and keeps the
// bytes in this stack's own Docker storage instead of an external service.
//
// Deliberately does NOT go through PATCH /v1/artist-artwork/artworks/:id —
// that endpoint resets verification_status to 'pending' on every edit
// (see catalog-repository.ts updatePersistedArtwork), which would pull
// thousands of already-verified artworks out of the public catalog. This
// script only ever touches artist_artwork.artwork_images.image_url via a
// direct UPDATE, so verification state is untouched. catalog-discovery-
// service picks up the new URL on its next periodic poll (<=60s, see
// CATALOG_SYNC_INTERVAL_MS in services/catalog-discovery-service/src/server.ts).
//
// Usage: node scripts/migrate-images-to-docker.mjs [limit]
//   limit defaults to everything still pointing at the two external hosts.
// Safe to re-run: already-migrated rows (image_url starting with /img/met-import/)
// no longer match the WHERE clause, so a re-run only processes what's left.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const POSTGRES_CONTAINER = process.env.POSTGRES_CONTAINER ?? "datn-postgres-1";
const GATEWAY_CONTAINER = process.env.GATEWAY_CONTAINER ?? "datn-web-gateway-1";
const VOLUME_TARGET_DIR = "/app/apps/web-gateway/public/img/met-import";
const PUBLIC_URL_PREFIX = "/img/met-import";
const CONCURRENCY = 6;
const FETCH_TIMEOUT_MS = 15_000;

const LIMIT = process.argv[2] ? Number(process.argv[2]) : undefined;

const EXTENSION_BY_CONTENT_TYPE = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", POSTGRES_CONTAINER, "psql", "-U", "atelier", "-d", "atelier", "-t", "-A", "-F", "\t"],
    { input: sql, encoding: "utf8" },
  );
}

function psqlScript(sql) {
  execFileSync("docker", ["exec", "-i", POSTGRES_CONTAINER, "psql", "-U", "atelier", "-d", "atelier", "-v", "ON_ERROR_STOP=1"], {
    input: sql,
    encoding: "utf8",
  });
}

function loadPendingRows() {
  const limitClause = LIMIT ? `limit ${Math.trunc(LIMIT)}` : "";
  const out = psql(
    `select id, image_url from artist_artwork.artwork_images
     where image_url like 'https://images.metmuseum.org/%' or image_url like 'https://openaccess-cdn.clevelandart.org/%'
     order by created_at ${limitClause};`,
  );
  return out
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [id, url] = line.split("\t");
      return { id, url };
    });
}

class BlockedError extends Error {}

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (res.status === 403 || res.status === 429) throw new BlockedError(`${res.status} for ${url}`);
    if (!res.ok) throw new Error(`request failed: ${res.status} ${url}`);
    return new Uint8Array(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

async function withRetry(fn, attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof BlockedError) throw err;
      if (i === attempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 700 * (i + 1)));
    }
  }
}

function guessExtension(contentType, url) {
  if (EXTENSION_BY_CONTENT_TYPE[contentType]) return EXTENSION_BY_CONTENT_TYPE[contentType];
  const match = /\.([a-zA-Z0-9]+)(?:\?|$)/.exec(url);
  return match ? match[1].toLowerCase() : "jpg";
}

function sqlEscape(value) {
  return value.replace(/'/g, "''");
}

async function main() {
  const rows = loadPendingRows();
  console.log(`Found ${rows.length} images still hotlinked to Met/Cleveland CDNs.`);
  if (rows.length === 0) return;

  const localDir = join(tmpdir(), `atelier-met-import-${Date.now()}`);
  mkdirSync(localDir, { recursive: true });

  const updates = [];
  let downloaded = 0;
  let failed = 0;
  let blocked = false;
  let cursor = 0;

  async function worker() {
    while (cursor < rows.length && !blocked) {
      const row = rows[cursor++];
      try {
        const contentTypeGuess = guessExtension(undefined, row.url);
        const bytes = await withRetry(() => fetchWithTimeout(row.url));
        const hash = createHash("sha256").update(bytes).digest("hex");
        const ext = contentTypeGuess;
        const filename = `${hash}.${ext}`;
        writeFileSync(join(localDir, filename), bytes);
        updates.push({ id: row.id, url: `${PUBLIC_URL_PREFIX}/${filename}` });
        downloaded += 1;
        if (downloaded % 100 === 0) console.log(`  downloaded ${downloaded}/${rows.length}`);
      } catch (err) {
        if (err instanceof BlockedError) {
          console.error(`ABORTING downloads: looks bot-blocked (${err.message}). Already downloaded ${downloaded}; re-run later to continue.`);
          blocked = true;
          return;
        }
        failed += 1;
        console.warn(`skip ${row.id}: ${err.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  console.log(`Downloaded ${downloaded}, failed ${failed}, pending-after-this-run ${rows.length - downloaded - failed}.`);
  if (updates.length === 0) {
    rmSync(localDir, { recursive: true, force: true });
    return;
  }

  console.log(`Copying ${updates.length} files into the ${GATEWAY_CONTAINER} volume...`);
  execFileSync("docker", ["exec", GATEWAY_CONTAINER, "mkdir", "-p", VOLUME_TARGET_DIR]);
  execFileSync("docker", ["cp", `${localDir}/.`, `${GATEWAY_CONTAINER}:${VOLUME_TARGET_DIR}`]);
  rmSync(localDir, { recursive: true, force: true });

  console.log(`Updating ${updates.length} rows in artist_artwork.artwork_images...`);
  const sql = [
    "begin;",
    "create temp table img_map(id uuid, new_url text);",
    `insert into img_map (id, new_url) values\n${updates
      .map((u) => `('${sqlEscape(u.id)}', '${sqlEscape(u.url)}')`)
      .join(",\n")};`,
    "update artist_artwork.artwork_images ai set image_url = m.new_url from img_map m where ai.id = m.id;",
    "commit;",
  ].join("\n");
  psqlScript(sql);

  console.log(`Done. ${updates.length} images now served from ${PUBLIC_URL_PREFIX}/ via the Docker volume.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
