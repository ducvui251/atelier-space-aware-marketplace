// Works out each artwork's main colours from its own image and prints the SQL that stores them in artist_artwork.artworks.dominant_colors.
//
// Run inside a container that has the images and `sharp` (the web gateway):
//   node artwork-colors.mjs < artworks.tsv > colors.sql
// Input, one artwork per line, tab separated: id, image path (e.g. /img/met-import/<hash>.jpg), current colours as JSON.
// Works whose image is not a local file (remote or missing) keep their colours, with old names mapped onto the palette below.
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";

const IMAGE_ROOT = process.env.IMAGE_ROOT ?? "/app/apps/web-gateway/public";

// Keep in step with SWATCHES in apps/web-gateway/src/lib/artwork-filters.ts (a test checks the names).
export const PALETTE = [
  ["Black", "#111111"], ["Brown", "#7a4b2a"], ["Red", "#c1272d"], ["Orange", "#e07a1f"], ["Yellow", "#f2c230"], ["Pink", "#e58fb0"],
  ["Purple", "#7b4aa3"], ["Navy", "#1f2a5c"], ["Blue", "#2f6fd0"], ["Light blue", "#8fc3e8"], ["Teal", "#2a8a8a"], ["Green", "#3f7d4e"],
  ["Olive", "#7b8a3a"], ["Grey", "#9b9b9b"], ["Beige", "#d8c3a0"], ["White", "#f7f5f0"],
];

/** Names the catalog used before this palette existed, for works we cannot read an image for. */
export const LEGACY = {
  warm: "Orange", Sand: "Beige", Ivory: "Beige", Bone: "Beige", Grey: "Grey", "Warm Grey": "Grey", Concrete: "Grey", Stone: "Grey",
  Charcoal: "Black", Ink: "Black", Black: "Black", "Pale Moss": "Olive", Ochre: "Orange", Terracotta: "Brown", Vermilion: "Red",
  Blue: "Blue", Green: "Green", Red: "Red", Sky: "Light blue", White: "White", Cream: "Beige",
};

/** Old catalog names to palette names (any letter case, each once). Names that map to nothing come back in `unmapped` and are dropped. */
export function mapLegacy(names) {
  const lookup = new Map([...PALETTE.map(([name]) => [name, name]), ...Object.entries(LEGACY)].map(([key, value]) => [key.toLowerCase(), value]));
  const colors = [], unmapped = [];
  for (const name of names) {
    const mapped = lookup.get(String(name).toLowerCase());
    if (!mapped) unmapped.push(name);
    else if (!colors.includes(mapped)) colors.push(mapped);
  }
  return { colors, unmapped };
}

const SHARE = 0.18; // a colour counts once it covers this much of the picture
const MAX_COLORS = 3;

function lab([r, g, b]) {
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, y = 0.2126 * R + 0.7152 * G + 0.0722 * B, z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const PALETTE_LAB = PALETTE.map(([name, h]) => [name, lab(hex(h))]);

/** The palette colour closest to a pixel, as people see colour (CIE Lab distance). */
export function nearestColor(rgb) {
  const point = lab(rgb);
  let best = PALETTE_LAB[0][0], bestDistance = Infinity;
  for (const [name, reference] of PALETTE_LAB) {
    const distance = (point[0] - reference[0]) ** 2 + (point[1] - reference[1]) ** 2 + (point[2] - reference[2]) ** 2;
    if (distance < bestDistance) { best = name; bestDistance = distance; }
  }
  return best;
}

/** Palette names for raw RGB pixels, most common first: those over SHARE of the picture, at least one, at most MAX_COLORS. */
export function dominantColors(pixels) {
  const counts = new Map();
  for (const pixel of pixels) counts.set(nearestColor(pixel), (counts.get(nearestColor(pixel)) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const chosen = ranked.filter(([, count]) => count / pixels.length >= SHARE).slice(0, MAX_COLORS).map(([name]) => name);
  return chosen.length ? chosen : [ranked[0][0]];
}

async function colorsOfImage(file) {
  const { default: sharp } = await import("sharp"); // loaded here so the colour logic above can be tested without it
  const { data, info } = await sharp(file, { failOn: "none" }).resize(24, 24, { fit: "inside" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const pixels = [];
  for (let i = 0; i < info.width * info.height; i++) pixels.push([data[i * 3], data[i * 3 + 1], data[i * 3 + 2]]);
  return dominantColors(pixels);
}

const sql = (value) => `'${value.replaceAll("'", "''")}'`;

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll("\\", "/").split("/").pop())) {
  const out = ["begin;"];
  let read = 0, mapped = 0, failed = 0;
  const unmappedNames = new Map(); // old names with no palette equivalent: dropped, and listed below so they can be added to LEGACY
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    const [id, image = "", current = "[]"] = line.split("\t");
    const file = image.startsWith("/") ? join(IMAGE_ROOT, image) : "";
    let colors;
    if (file && existsSync(file)) {
      try { colors = await colorsOfImage(file); read++; } catch { failed++; }
    }
    if (!colors) {
      const result = mapLegacy(JSON.parse(current));
      colors = result.colors;
      for (const name of result.unmapped) unmappedNames.set(name, (unmappedNames.get(name) ?? 0) + 1);
      mapped++;
    }
    if (colors.length) out.push(`update artist_artwork.artworks set dominant_colors = ${sql(JSON.stringify(colors))}::jsonb where id = ${sql(id)}::uuid;`);
  }
  out.push("commit;");
  console.log(out.join("\n"));
  console.error(`colours read from images: ${read}, kept or mapped: ${mapped}, unreadable images: ${failed}`);
  if (unmappedNames.size) console.error(`names with no palette equivalent (dropped): ${[...unmappedNames].map(([name, count]) => `${name} x${count}`).join(", ")}`);
}
