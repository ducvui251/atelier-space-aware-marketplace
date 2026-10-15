import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mapMetArtworkTags } from "./pull-met-artworks.mjs";
import {
  buildMissingTagPatch,
  parseArguments,
  tagCoverage,
} from "./backfill-artwork-tags.mjs";

test("backfill CLI keeps parsed option names usable by main", () => {
  assert.deepEqual(
    parseArguments([
      "--input", "artworks.json",
      "--manifest", "manifest.json",
      "--met-cache", "met-cache.json",
      "--checkpoint", "checkpoint.json",
      "--report", "report.json",
      "--service-url", "http://artist-artwork",
      "--met-api-url", "http://met",
      "--batch-size", "25",
    ]),
    {
      apply: false,
      dryRun: true,
      resume: false,
      input: "artworks.json",
      manifest: "manifest.json",
      met_cache: "met-cache.json",
      checkpoint: "checkpoint.json",
      report: "report.json",
      service_url: "http://artist-artwork",
      met_api_url: "http://met",
      batchSize: 25,
    },
  );
});

test("Met mapping uses explicit tags and leaves unsupported terms visible", () => {
  assert.deepEqual(mapMetArtworkTags({ tags: [{ term: "Abstract" }, { term: "Blue" }, { term: "Unknown term" }], medium: "Red oil painting" }), {
    style: ["Abstract"], dominantColors: ["Blue"], sourceTerms: ["Abstract", "Blue", "Unknown term"], unmappedTerms: ["Unknown term"],
  });
  assert.deepEqual(mapMetArtworkTags({ medium: "Red abstract painting" }).style, []);
});

test("offline CLI honors batch size without modifying input or applying metadata", async t => {
  const dir = await mkdtemp(join(tmpdir(), "atelier-tags-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = join(dir, "artworks.json");
  const cache = join(dir, "cache.json");
  const report = join(dir, "report.json");
  const artworks = [1, 2].map(id => ({ id: String(id), source: "met", objectId: id, style: [], dominantColors: ["Blue"] }));
  await writeFile(input, JSON.stringify(artworks));
  await writeFile(cache, JSON.stringify([1, 2].map(objectID => ({ objectID, tags: [{ term: "Abstract" }] }))));
  execFileSync(process.execPath, [fileURLToPath(new URL("./backfill-artwork-tags.mjs", import.meta.url)), "--input", input, "--met-cache", cache, "--batch-size", "1", "--report", report], { stdio: "pipe" });
  const result = JSON.parse(await readFile(report, "utf8"));
  assert.equal(result.mode, "dry-run");
  assert.equal(result.rows.length, 1);
  assert.equal(result.input.batchSize, 1);
  assert.deepEqual(JSON.parse(await readFile(input, "utf8")), artworks);
});

test("backfill only fills empty tag fields", () => {
  assert.deepEqual(
    buildMissingTagPatch(
      { style: [], dominantColors: ["Blue"] },
      { style: ["Abstract"], dominantColors: ["Red"] },
    ),
    {
      before: { style: [], dominantColors: ["Blue"] },
      after: { style: ["Abstract"], dominantColors: ["Blue"] },
      patch: { style: ["Abstract"] },
      missingFields: ["style"],
      unresolvedFields: [],
      source: {
        style: ["Abstract"],
        dominantColors: ["Red"],
        sourceTerms: [],
        unmappedTerms: [],
      },
    },
  );
});

test("tag coverage reports missing fields without mutating artwork", () => {
  assert.deepEqual(
    tagCoverage([
      { style: ["Abstract"], dominantColors: ["Blue"] },
      { style: [], dominantColors: ["Red"] },
    ]),
    {
      total: 2,
      stylesPresent: 1,
      colorsPresent: 2,
      complete: 1,
      missingStyles: 1,
      missingColors: 0,
    },
  );
});
