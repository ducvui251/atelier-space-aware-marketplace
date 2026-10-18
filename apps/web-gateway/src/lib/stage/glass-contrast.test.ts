import { basename, join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { contrastRatio, luminance } from "./contrast";
import { GLASS } from "./stage-glass";
import { STAGE_ROOMS } from "./stage-rooms";

type Rgb = [number, number, number];
const AA = 4.5;
const GRAIN = 0.5 * 0.9 * 0.16; // the overlay grain's mean white lift, as in contrast.test.ts (it sits under the dim)
const VIEWPORTS = [
  { name: "desktop 1440x900", w: 1440, h: 900 },
  { name: "phone 375x812", w: 375, h: 812 },
];
const rgb = (s: string) => s.split(" ").map(Number) as Rgb;
const blend = (top: readonly number[], bottom: readonly number[], a: number) => [0, 1, 2].map((c) => top[c] * a + bottom[c] * (1 - a)) as Rgb;
const [TINT, TEXT, DIM, SUCCESS, WARNING] = [GLASS.tint, GLASS.text, GLASS.dimRgb, GLASS.success, GLASS.warning].map(rgb);

/**
 * The sheet at full scroll as the page paints it: the room photo cover-fitted to the viewport, lifted by the grain,
 * blurred and dimmed by .stage-dim, then a glass card (--glass-surface) over it. The worst case for light text is the
 * brightest decile: the 90th-percentile pixel of the whole viewport (text can sit anywhere on the sheet). The cards'
 * own backdrop blur only evens the photo out further, so leaving it out keeps the gate on the strict side.
 */
async function glassBackdrop(id: string, { w, h }: (typeof VIEWPORTS)[number]): Promise<Rgb> {
  const { data } = await sharp(join(process.cwd(), "public/stage", `${id}-1280.webp`))
    .resize({ width: w, height: h, fit: "cover", position: "centre" })
    .blur(GLASS.photoBlurPx) // sharp blurs after the resize: CSS px on the viewport, like backdrop-filter
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const n = w * h;
  const channels = [0, 1, 2].map((c) => Array.from({ length: 256 }, (_, value) => {
    const lifted = 255 * GRAIN + value * (1 - GRAIN);
    const dimmed = DIM[c] * GLASS.dimAlphaMax + lifted * (1 - GLASS.dimAlphaMax);
    return TINT[c] * GLASS.surfaceAlpha + dimmed * (1 - GLASS.surfaceAlpha);
  }));
  const light = channels.map((values, c) => values.map((value) => {
    const color: Rgb = [0, 0, 0];
    color[c] = value;
    return luminance(color);
  }));
  const lum = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    lum[i] = light[0][data[3 * i]] + light[1][data[3 * i + 1]] + light[2][data[3 * i + 2]];
  }
  const p90 = lum.slice().sort()[Math.floor(0.9 * (n - 1))];
  const i = lum.indexOf(p90);
  const result: Rgb = [channels[0][data[3 * i]], channels[1][data[3 * i + 1]], channels[2][data[3 * i + 2]]];
  expect(luminance(result)).toBeCloseTo(p90, 12);
  return result;
}

// What sits on the glass, as [label, (backdrop) => [text colour, the colour right under it]].
const headerOverWhite = blend(DIM, [255, 255, 255], GLASS.headerAlpha);
const highlight = (bg: Rgb) => blend(TINT, bg, GLASS.highlightAlpha); // --muted inside a card (image placeholders)
const INKS: [string, (bg: Rgb) => [Rgb, Rgb]][] = [
  ["text and focus rings (--foreground, --ring)", (bg) => [TEXT, bg]],
  ["muted text (--muted-foreground)", (bg) => [blend(TEXT, bg, GLASS.mutedAlpha), bg]],
  ["subdued text (--subdued: sizes, placeholders, footer)", (bg) => [blend(TEXT, bg, GLASS.subduedAlpha), bg]],
  ["muted text on a highlight in a card (No image)", (bg) => [blend(TEXT, highlight(bg), GLASS.mutedAlpha), highlight(bg)]],
  ["success text (Verified)", (bg) => [SUCCESS, bg]],
  ["warning text (Pending review; form errors, the --destructive remap)", (bg) => [WARNING, bg]],
  ["success badge", (bg) => [SUCCESS, blend(SUCCESS, bg, GLASS.softAlpha)]],
  ["warning badge (Pending; error alerts, the --destructive-soft remap)", (bg) => [WARNING, blend(WARNING, bg, GLASS.softAlpha)]],
  // the sheet-mode header's dark glass over a near-white artwork scrolling under it (its blur cannot darken white)
  ["header text over a white artwork", () => [TEXT, headerOverWhite]],
  ["header muted nav links over a white artwork", () => [blend(TEXT, headerOverWhite, GLASS.mutedAlpha), headerOverWhite]],
];

it("dark ink reads on the cream fills (selected toggle, Monochrome tile, availability badge over any picture) and cream on dark ink (a select's open list)", () => {
  expect(contrastRatio(DIM, TEXT)).toBeGreaterThanOrEqual(AA);
  expect(contrastRatio(DIM, blend(TEXT, [0, 0, 0], 0.85))).toBeGreaterThanOrEqual(AA); // bg-foreground/85 on a black picture
});

describe("text on the glass sheet over the real photos (full scroll, brightest decile)", () => {
  const backdrops = new Map<string, Promise<Rgb>>();
  for (const room of STAGE_ROOMS)
    for (const vp of VIEWPORTS) {
      const key = `${room.image}|${vp.name}`;
      if (!backdrops.has(key)) backdrops.set(key, glassBackdrop(basename(room.image), vp));
      const backdrop = backdrops.get(key)!;
      for (const [label, layer] of INKS)
        it(`${room.id}, ${vp.name}: ${label} at least ${AA}:1`, async () => {
          const [fg, bg] = layer(await backdrop);
          expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(AA);
        });
    }
});
