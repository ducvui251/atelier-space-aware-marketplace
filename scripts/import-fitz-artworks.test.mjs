import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { validateManifest, importRecords, prepareImage } from "./import-fitz-artworks.mjs";

const manifest = JSON.parse(readFileSync(new URL("./fitz-artworks.json", import.meta.url), "utf8"));

test("Fitz manifest has unique museum identities and complete purchasable records", () => {
  const records = validateManifest(manifest);
  assert.ok(records.length > 0);
  const sample = records.find((r) => r.payload.sourceKey === "fitzwilliam:2387");
  assert.equal(sample.payload.artist.displayName, "Edgar Degas");
  assert.equal(sample.payload.price, 1500);
  assert.equal(sample.payload.widthCm, 54.6);
  assert.equal(sample.payload.heightCm, 65.7);
  assert.match(sample.sourceNotes, /1875.*1877/);
  for (const record of validateManifest(manifest)) {
    assert.doesNotMatch(record.payload.description, /\n\n|Fitzwilliam Museum collection record|Demo price assigned|Date:|Image credit:/);
    assert.equal(Object.hasOwn(record.payload, "sourceNotes"), false);
  }
  assert.equal(validateManifest(manifest).find(r => r.payload.sourceKey === "fitzwilliam:PD.4-1950").payload.description,
    "The Earl of Northampton is shown in a grand interior, surrounded by objects that signal education and social standing.");
  assert.throws(() => validateManifest({ ...manifest, artworks: [...manifest.artworks, manifest.artworks[0]] }), /Duplicate/);
  assert.throws(() => validateManifest({ ...manifest, artworks: [{ ...manifest.artworks[0], sourceImageUrl: "http://localhost/private" }] }), /image source/i);
});

test("failed imports are reported individually and retries use the same source key", async () => {
  const records = validateManifest(manifest).slice(0, 2);
  const calls = [];
  const result = await importRecords(records, async (record) => {
    calls.push(record.payload.sourceKey);
    if (calls.length === 1) throw new Error("Temporary upstream failure");
    return { action: "unchanged", artwork: { id: "existing" } };
  });
  assert.equal(result.failed, 1);
  assert.equal(result.unchanged, records.length - 1);
  assert.equal(result.results[0].sourceKey, records[0].payload.sourceKey);
  assert.match(result.results[0].error, /Temporary upstream failure/);
});

test("embedded model paintings retain their physical aspect ratio and are reusable without a museum download", async () => {
  const directory = await mkdtemp(join(tmpdir(), "atelier-fitz-test-"));
  try {
    const record = validateManifest(manifest).find((r) => r.payload.sourceKey === "fitzwilliam:PD.6-2002");
    await prepareImage(record, directory);
    const file = join(directory, "fitz-PD-6-2002.jpg");
    const metadata = await sharp(file).metadata();
    assert.ok(Math.abs(metadata.width / metadata.height - record.payload.widthCm / record.payload.heightCm) < 0.005);
    assert.equal(metadata.format, "jpeg");
    const before = readFileSync(file);
    await prepareImage(record, directory);
    assert.deepEqual(readFileSync(file), before);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
