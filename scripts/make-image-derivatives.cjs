// Writes <=1600px copies of oversized artwork images into <dir>/w1600/. Originals are never touched.
// Run from /app/apps/web-gateway in the web-gateway image (where sharp is installed): node make-image-derivatives.cjs <met-import dir>
// Prints "<file>" for every derivative that exists afterwards; safe to re-run (existing copies are skipped).
const { readdirSync, mkdirSync, existsSync } = require("node:fs");
const { join } = require("node:path");
const sharp = require(require.resolve("sharp", { paths: [require.resolve("next", { paths: [process.cwd()] })] }));

const MAX = 1600;
const dir = process.argv[2];
if (!dir) throw new Error("usage: make-image-derivatives.cjs <dir>");
const out = join(dir, "w1600");
mkdirSync(out, { recursive: true });

(async () => {
  for (const name of readdirSync(dir)) {
    if (!/\.(jpe?g|png|webp)$/i.test(name)) continue;
    const target = join(out, name);
    if (existsSync(target)) { console.log(name); continue; }
    try {
      const image = sharp(join(dir, name), { sequentialRead: true });
      const { width = 0, height = 0 } = await image.metadata();
      if (Math.max(width, height) <= MAX) continue;
      await image.rotate().resize({ width: MAX, height: MAX, fit: "inside" }).toFile(target);
      console.log(name);
    } catch (error) {
      console.error(`skip ${name}: ${error.message}`);
    }
  }
})();
