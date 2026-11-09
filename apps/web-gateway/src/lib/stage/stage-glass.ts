import { SCRIM_STOPS } from "./stage-scrim";

/**
 * The warm glass the stage pages sit on, over the fixed room photo. Single source: SiteChrome sets glassVars() on
 * the wrapper, globals.css only arranges the --glass-* variables, Stage.tsx drives the dim with dimOpacity.
 */
export const GLASS = {
  tint: "255 244 230", // the plaster in the photos
  surfaceAlpha: 0.07,
  borderAlpha: 0.16,
  highlightAlpha: 0.14, // 1px inner top edge
  blurPx: 18,
  saturate: 1.25,
  shadowAlpha: 0.24, // neutral drop shadow, never a coloured glow
  text: "250 246 240", // #faf6f0, the hero copy
  mutedAlpha: 0.76, // muted and subdued: 4.5:1 on the real photos (glass-contrast.test.ts)
  subduedAlpha: 0.6,
  success: "198 216 198", // the paper sage and ochre, lifted to read on the dark glass
  warning: "230 201 138",
  danger: "240 163 155", // the work theme error and rejected ink: a red that stays apart from the warning ochre, 4.5:1 on the ink
  softAlpha: 0.16, // success/warning badge fill
  dimRgb: SCRIM_STOPS.rgb.join(" "), // one light fall-off with the hero scrim; also the dark ink on cream fills
  dimAlphaMax: 0.82,
  photoBlurPx: 6,
  headerAlpha: 0.72, // the sheet-mode header: dark glass, 4.5:1 for its muted links even over a white artwork
  headerBlurPx: 16,
  accent: "226 140 128", // the work theme ink for oxblood used as text or a border: a lifted oxblood, 4.5:1 on the ink, a card and a popup
  primary: "162 74 65", // the work theme primary fill (Approve, New listing...): cream text on it 4.5:1, the button 3:1 on the ink
  popupRgb: "40 34 30", // the work theme dropdowns, menus and dialogs: a solid step above the ink, never translucent (the page would show through the text)
  fieldBorderAlpha: 0.4, // the work theme input and dropdown border: 3:1 against its card (non-text contrast); the 0.16 hairline is for panels
};

export function glassVars(): Record<`--glass-${string}`, string> {
  const g = GLASS;
  return {
    "--glass-surface": `rgb(${g.tint} / ${g.surfaceAlpha})`,
    "--glass-border": `rgb(${g.tint} / ${g.borderAlpha})`,
    "--glass-highlight": `rgb(${g.tint} / ${g.highlightAlpha})`,
    "--glass-blur": `${g.blurPx}px`,
    "--glass-saturate": String(g.saturate),
    "--glass-shadow": `inset 0 1px 0 rgb(${g.tint} / ${g.highlightAlpha}), 0 12px 32px rgb(0 0 0 / ${g.shadowAlpha})`, // top edge + drop
    "--glass-text": `rgb(${g.text})`,
    "--glass-text-muted": `rgb(${g.text} / ${g.mutedAlpha})`,
    "--glass-text-subdued": `rgb(${g.text} / ${g.subduedAlpha})`,
    "--glass-ink": `rgb(${g.dimRgb})`,
    "--glass-success": `rgb(${g.success})`,
    "--glass-success-soft": `rgb(${g.success} / ${g.softAlpha})`,
    "--glass-warning": `rgb(${g.warning})`,
    "--glass-warning-soft": `rgb(${g.warning} / ${g.softAlpha})`,
    "--glass-dim-rgb": g.dimRgb,
    "--glass-dim-alpha": String(g.dimAlphaMax),
    "--glass-photo-blur": `${g.photoBlurPx}px`,
    "--glass-header": `rgb(${g.dimRgb} / ${g.headerAlpha})`,
    "--glass-header-blur": `${g.headerBlurPx}px`,
    "--glass-accent": `rgb(${g.accent})`,
    "--glass-primary": `rgb(${g.primary})`,
    "--glass-popup": `rgb(${g.popupRgb})`,
    "--glass-field-border": `rgb(${g.tint} / ${g.fieldBorderAlpha})`,
    "--glass-danger": `rgb(${g.danger})`,
    "--glass-danger-soft": `rgb(${g.danger} / ${g.softAlpha})`,
  };
}

/** The dim takes over from the hero scrim (one continuous fall-off): their opacities for a dim opacity `o`. */
export const dimStyles = (o: number) => ({ dim: o, scrim: 1 - o });

/** Opacity of the dim over the photo: 0 until 15% of the hero has scrolled away, 1 from 90%, linear between. */
export function dimOpacity(scrollY: number, heroHeight: number): number {
  if (heroHeight <= 0) return 1;
  return Math.min(1, Math.max(0, (scrollY - 0.15 * heroHeight) / (0.75 * heroHeight)));
}
