import { COLOR_PALETTE } from "./artwork-filters";

type Rgb = [number, number, number];

/** A colour counts once it covers this much of the picture; a work keeps at most MAX_COLORS. Same rules as scripts/artwork-colors.mjs. */
const SHARE = 0.18;
const MAX_COLORS = 3;

function lab([r, g, b]: Rgb): Rgb {
  const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, y = 0.2126 * R + 0.7152 * G + 0.0722 * B, z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const PALETTE_LAB = COLOR_PALETTE.map(([name, hex]) => [name, lab(rgbOf(hex))] as const);

/** The palette colour closest to a pixel, as people see colour (CIE Lab distance). */
export function nearestColor(rgb: Rgb): string {
  const point = lab(rgb);
  let best = PALETTE_LAB[0][0], bestDistance = Infinity;
  for (const [name, reference] of PALETTE_LAB) {
    const distance = (point[0] - reference[0]) ** 2 + (point[1] - reference[1]) ** 2 + (point[2] - reference[2]) ** 2;
    if (distance < bestDistance) { best = name; bestDistance = distance; }
  }
  return best;
}

/** Palette names for pixels, most common first: those over SHARE of the picture, at least one, at most MAX_COLORS. */
export function dominantColors(pixels: Rgb[]): string[] {
  if (pixels.length === 0) return [];
  const counts = new Map<string, number>();
  for (const pixel of pixels) {
    const name = nearestColor(pixel);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const chosen = ranked.filter(([, count]) => count / pixels.length >= SHARE).slice(0, MAX_COLORS).map(([name]) => name);
  return chosen.length ? chosen : [ranked[0][0]];
}

/** The main colours of an uploaded image. Anything unreadable gives none, so a odd file never fails the upload. */
export async function colorsOfImage(image: Uint8Array | Buffer): Promise<string[]> {
  try {
    const { default: sharp } = await import("sharp");
    const { data, info } = await sharp(image, { failOn: "none" }).resize(24, 24, { fit: "inside" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixels: Rgb[] = [];
    for (let i = 0; i < info.width * info.height; i++) pixels.push([data[i * 3], data[i * 3 + 1], data[i * 3 + 2]]);
    return dominantColors(pixels);
  } catch {
    return [];
  }
}

export { normalizeColors } from "./artwork-filters";
