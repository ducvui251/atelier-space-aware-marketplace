// Local preview: node --experimental-strip-types scripts/import-fitz-artworks.mjs
// Local import:  node --experimental-strip-types scripts/import-fitz-artworks.mjs --apply [--only 2387]
// Local Docker: docker compose -f docker-compose.yml -f docker-compose.dev.yml exec -e ARTIST_ARTWORK_URL=http://artist-artwork-service:4103 web-gateway node --experimental-strip-types scripts/import-fitz-artworks.mjs --apply
// On Docker hosts, copy the prepared /img/met-import/ images into the existing persistent volume separately.
import { readFile, mkdir, access, writeFile, rename } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve, basename } from "node:path";
import { createRequire } from "node:module";
import sharp from "sharp";
import { FitzArtworkImportRequestSchema } from "../packages/contracts/src/v1.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const imageHosts = new Set(["data.fitzmuseum.cam.ac.uk", "fitz-cms-images.s3.eu-west-2.amazonaws.com"]);

export function validateManifest(manifest) {
  if (manifest.templateId !== "gallery-3-fitz-favourites" || !Array.isArray(manifest.artworks) || !manifest.artworks.length) {
    throw new Error("Expected a nonempty Fitz Favourites artwork manifest");
  }
  const keys = new Set();
  const images = new Set();
  return manifest.artworks.map(({ sourceImageUrl, sourceRecordUrl, sourceNotes, materialIndices, modelImage, ...payload }) => {
    const parsed = FitzArtworkImportRequestSchema.parse(payload);
    if (keys.has(parsed.sourceKey)) throw new Error(`Duplicate source key: ${parsed.sourceKey}`);
    keys.add(parsed.sourceKey);
    if (images.has(parsed.imageUrl)) throw new Error(`Duplicate image path: ${parsed.imageUrl}`);
    images.add(parsed.imageUrl);
    if (modelImage && (sourceImageUrl || modelImage.rotation !== 180 || !materialIndices?.includes(modelImage.materialIndex))) {
      throw new Error(`Invalid model image source: ${parsed.sourceKey}`);
    }
    if (sourceImageUrl) {
      const image = new URL(sourceImageUrl);
      if (image.protocol !== "https:" || !imageHosts.has(image.hostname) || image.username || image.password) throw new Error(`Invalid image source: ${parsed.sourceKey}`);
    } else if (!modelImage || modelImage.rotation !== 180 || !materialIndices?.includes(modelImage.materialIndex)) {
      throw new Error(`Invalid model image source: ${parsed.sourceKey}`);
    }
    if (!/^https:\/\/data\.fitzmuseum\.cam\.ac\.uk\/id\/object\/\d+$/.test(sourceRecordUrl)) throw new Error(`Invalid museum record: ${parsed.sourceKey}`);
    if (!Array.isArray(materialIndices) || !materialIndices.length || materialIndices.some((i) => !Number.isInteger(i) || i < 0)) throw new Error(`Missing model material: ${parsed.sourceKey}`);
    return { payload: parsed, sourceImageUrl, sourceRecordUrl, sourceNotes, materialIndices, modelImage };
  });
}

export async function importRecords(records, importOne) {
  const summary = { created: 0, updated: 0, unchanged: 0, failed: 0, results: [] };
  for (const record of records) {
    const sourceKey = record.payload.sourceKey;
    try {
      const result = await importOne(record);
      if (!["created", "updated", "unchanged"].includes(result.action) || !result.artwork?.id) throw new Error("Invalid import response");
      summary[result.action]++;
      summary.results.push({ sourceKey, action: result.action, artworkId: result.artwork.id });
    } catch (error) {
      summary.failed++;
      summary.results.push({ sourceKey, error: error.message });
    }
  }
  return summary;
}

let basisModule;
async function modelImagePipeline(record) {
  const model = await readFile(resolve(root, "apps/web-gateway/public/pre-made-models/gallery-3-fitz-favourites.glb"));
  const jsonLength = model.readUInt32LE(12);
  const gltf = JSON.parse(model.subarray(20, 20 + jsonLength));
  const textureIndex = gltf.materials[record.modelImage.materialIndex].pbrMetallicRoughness.baseColorTexture.index;
  const imageIndex = gltf.textures[textureIndex].extensions.KHR_texture_basisu.source;
  const view = gltf.bufferViews[gltf.images[imageIndex].bufferView];
  const offset = 28 + jsonLength + (view.byteOffset ?? 0);
  if (!basisModule) {
    const require = createRequire(import.meta.url);
    basisModule = require(resolve(root, "apps/web-gateway/public/basis/basis_transcoder.js"))({
      wasmBinary: await readFile(resolve(root, "apps/web-gateway/public/basis/basis_transcoder.wasm")),
    }).then((basis) => { basis.initializeBasis(); return basis; });
  }
  const basis = await basisModule;
  const file = new basis.KTX2File(new Uint8Array(model.subarray(offset, offset + view.byteLength)));
  try {
    if (!file.isValid() || !file.startTranscoding()) throw new Error("Invalid embedded KTX2 image");
    const width = file.getWidth(), height = file.getHeight();
    const rgba = new Uint8Array(file.getImageTranscodedSizeInBytes(0, 0, 0, 13));
    if (!file.transcodeImage(rgba, 0, 0, 0, 13, 0, -1, -1)) throw new Error("KTX2 decoding failed");
    const ratio = record.payload.widthCm / record.payload.heightCm;
    const longest = Math.max(width, height);
    // Reviewed full-painting materials have stretched textures, with no frame or atlas padding.
    const oriented = await sharp(Buffer.from(rgba), { raw: { width, height, channels: 4 } }).rotate(record.modelImage.rotation)
      .resize(ratio >= 1 ? longest : Math.round(longest * ratio), ratio >= 1 ? Math.round(longest / ratio) : longest, { fit: "fill" }).png().toBuffer();
    return sharp(oriented);
  } finally { file.close(); file.delete(); }
}

export async function prepareImage(record, directory) {
  const target = resolve(directory, basename(record.payload.imageUrl));
  // shortcut: derivatives are reused by filename; choose a new filename when correcting image sources or dimensions.
  try { await access(target); await sharp(target).metadata(); return; } catch { /* Download missing or unreadable derivatives. */ }
  let pipeline;
  if (record.modelImage) pipeline = await modelImagePipeline(record);
  else {
    const response = await fetch(record.sourceImageUrl, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Image download returned HTTP ${response.status}`);
    if (!imageHosts.has(new URL(response.url).hostname)) throw new Error("Image redirected outside museum hosts");
    const chunks = []; let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 20_000_000) throw new Error("Source image exceeds 20 MB");
      chunks.push(chunk);
    }
    pipeline = sharp(Buffer.concat(chunks), { limitInputPixels: 40_000_000 });
  }
  const derivative = await pipeline
    .rotate().resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  if (derivative.length > 5_000_000) throw new Error("Prepared image exceeds 5 MB");
  await mkdir(directory, { recursive: true });
  await writeFile(`${target}.tmp`, derivative);
  await rename(`${target}.tmp`, target);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg, i) => arg !== "--apply" && arg !== "--only" && args[i - 1] !== "--only")) throw new Error("Usage: import-fitz-artworks.mjs [--apply] [--only accession]");
  const manifest = JSON.parse(await readFile(new URL("./fitz-artworks.json", import.meta.url), "utf8"));
  let records = validateManifest(manifest);
  const onlyIndex = args.indexOf("--only");
  if (onlyIndex !== -1) records = records.filter((r) => r.payload.sourceKey === `fitzwilliam:${args[onlyIndex + 1]}`);
  if (!records.length) throw new Error("No matching reviewed artwork");
  const unresolved = manifest.unresolved ?? [];
  if (!args.includes("--apply")) {
    console.log(JSON.stringify({ dryRun: true, reviewed: records.length, unresolved, artworks: records.map((r) => ({ sourceKey: r.payload.sourceKey, title: r.payload.title, artist: r.payload.artist.displayName, price: r.payload.price })) }, null, 2));
    return;
  }
  let token = process.env.ATELIER_INTERNAL_SERVICE_TOKEN;
  if (!token) {
    const env = await readFile(resolve(root, ".env"), "utf8");
    token = env.match(/^ATELIER_INTERNAL_SERVICE_TOKEN=(.+)$/m)?.[1]?.trim().replace(/^(['"])(.*)\1$/, "$2");
  }
  if (!token) throw new Error("ATELIER_INTERNAL_SERVICE_TOKEN is required");
  const serviceUrl = process.env.ARTIST_ARTWORK_URL ?? "http://localhost:4103";
  const imageDirectory = process.env.FITZ_IMAGE_DIRECTORY ?? resolve(root, "apps/web-gateway/public/img/met-import");
  const summary = await importRecords(records, async (record) => {
    await prepareImage(record, imageDirectory);
    const response = await fetch(`${serviceUrl.replace(/\/$/, "")}/v1/artist-artwork/imports/fitz`, {
      method: "POST", headers: { "content-type": "application/json", "x-service-token": token },
      body: JSON.stringify(record.payload), signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Catalog import returned HTTP ${response.status}`);
    return response.json();
  });
  console.log(JSON.stringify({ ...summary, unresolved }, null, 2));
  if (summary.failed) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
