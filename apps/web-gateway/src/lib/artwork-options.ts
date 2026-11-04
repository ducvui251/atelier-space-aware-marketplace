// What the New listing form lets an artist pick. The lists are the values the catalog really holds (counted in the artworks table,
// most used first), so a new work is described the way the 4,900 existing ones are and filters keep working.

/** Styles that say HOW a work is made. Picking one is what a work's "Medium" is built from, so there is no Medium box to fill in. */
export const TECHNIQUE_STYLES = ["Oil Painting", "Ink Painting", "Tempera", "Watercolor", "Gouache", "Mixed Media", "Fresco", "Enamel", "Drawing", "Print", "Photography", "Painting"] as const;
/** Styles that say what a work shows or how it feels. */
export const SUBJECT_STYLES = ["Traditional", "Contemporary", "Portrait", "Landscape", "Abstract", "Still Life", "Minimal", "Expressionism", "Botanical", "Architecture", "Gestural", "Realism", "Urban", "Organic"] as const;

/** The colour script keeps at most this many colours per picture. */
export const MAX_DOMINANT_COLORS = 3;

const lower = (text: string) => text.trim().toLowerCase();

export function isTechniqueStyle(style: string): boolean {
  return TECHNIQUE_STYLES.some((technique) => lower(technique) === lower(style));
}

/** The work's Medium from the technique styles picked ("Ink painting, watercolor"); "" when none. Cut to the 100 characters the API allows. */
export function mediumFromStyles(styles: readonly string[]): string {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const style of styles) {
    if (!isTechniqueStyle(style) || seen.has(lower(style))) continue;
    seen.add(lower(style));
    names.push(lower(style));
  }
  const text = names.join(", ");
  return (text.charAt(0).toUpperCase() + text.slice(1)).slice(0, 100).trim();
}

/** Styles spelled the way the lists spell them ("abstract" → "Abstract"), without repeats, so a chip shows as picked whatever the old capitals. */
export function canonicalStyles(styles: readonly string[]): string[] {
  const byLower = new Map<string, string>([...TECHNIQUE_STYLES, ...SUBJECT_STYLES].map((style) => [lower(style), style]));
  return [...new Set(styles.map((style) => byLower.get(lower(style)) ?? style.trim()))].filter(Boolean);
}

/** The two groups of styles to show. A style an older artwork already carries that is on neither list goes under subject, so nothing is lost on edit. */
export function styleGroups(current: readonly string[]): { technique: string[]; subject: string[] } {
  const known = new Set([...TECHNIQUE_STYLES, ...SUBJECT_STYLES].map(lower));
  const extras: string[] = [];
  for (const style of current) {
    if (!known.has(lower(style))) {
      known.add(lower(style));
      extras.push(style);
    }
  }
  return { technique: [...TECHNIQUE_STYLES], subject: [...SUBJECT_STYLES, ...extras] };
}

/** Portrait, landscape or square from the two sizes; square when the short side is at least 95% of the long one. */
export function orientationFor(widthCm: number, heightCm: number): "portrait" | "landscape" | "square" {
  if (!(widthCm > 0) || !(heightCm > 0)) return "portrait";
  if (Math.min(widthCm, heightCm) / Math.max(widthCm, heightCm) >= 0.95) return "square";
  return heightCm > widthCm ? "portrait" : "landscape";
}
