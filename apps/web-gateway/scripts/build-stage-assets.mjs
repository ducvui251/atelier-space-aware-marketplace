// Builds the stage room photos: r{n}-{id}.jpg -> public/stage/{id}-{width}.{avif,webp}.
// Usage: node scripts/build-stage-assets.mjs [--src <dir>]   (default ../../docs/superpowers/prototype/rooms)
// Photos narrower than a target width are not enlarged, so the -1920 files match the source until
// higher-resolution photos replace it. Re-measure the arches in stage-rooms.ts whenever the photos change.
import { mkdirSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = fileURLToPath(new URL("..", import.meta.url));
const flag = process.argv.indexOf("--src");
const src = resolve(root, flag > 0 ? process.argv[flag + 1] : "../../docs/superpowers/prototype/rooms");
const out = resolve(root, "public/stage");
mkdirSync(out, { recursive: true });

for (const file of readdirSync(src)) {
  const id = /^r\d+-(.+)\.jpg$/.exec(file)?.[1];
  if (!id) continue;
  for (const width of [1280, 1920]) {
    const img = () => sharp(resolve(src, file)).resize({ width, withoutEnlargement: true });
    await img().avif({ quality: 55 }).toFile(resolve(out, `${id}-${width}.avif`));
    await img().webp({ quality: 72 }).toFile(resolve(out, `${id}-${width}.webp`));
    console.log(`${id}-${width}`);
  }
}
