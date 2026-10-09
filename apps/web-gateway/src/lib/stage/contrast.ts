type Rgb = readonly [number, number, number];

/** WCAG relative luminance of an sRGB colour (channels 0-255, fractions allowed). */
export function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio, 1 to 21. */
export function contrastRatio(foregroundRgb: Rgb, backgroundRgb: Rgb): number {
  const [a, b] = [luminance(foregroundRgb), luminance(backgroundRgb)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
