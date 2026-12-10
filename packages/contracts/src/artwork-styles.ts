// The three groups an artwork's styles come from. Shared so the web app's form and the recommendation service agree on
// what "the same kind of work" means.

/** Styles that say HOW a work is made. Picking one is what a work's "Medium" is built from, so there is no Medium box to fill in. */
export const TECHNIQUE_STYLES = ["Oil Painting", "Ink Painting", "Tempera", "Watercolor", "Gouache", "Mixed Media", "Fresco", "Enamel", "Drawing", "Print", "Photography", "Painting"] as const;
/** Styles that say what a work shows or how it feels. */
export const SUBJECT_STYLES = ["Traditional", "Contemporary", "Portrait", "Landscape", "Abstract", "Still Life", "Minimal", "Botanical", "Architecture", "Gestural", "Urban", "Organic", "Cityscape", "Genre Scene", "Illustration", "Nude", "Religious", "Sketch"] as const;

/** The 27 WikiArt art movements; the same names services/ai-classification-service/src/art_styles.py suggests. */
export const MOVEMENT_STYLES = ["Abstract Expressionism", "Action Painting", "Analytical Cubism", "Art Nouveau", "Baroque", "Color Field Painting", "Contemporary Realism", "Cubism", "Early Renaissance", "Expressionism", "Fauvism", "High Renaissance", "Impressionism", "Mannerism", "Minimalism", "Naive Art", "New Realism", "Northern Renaissance", "Pointillism", "Pop Art", "Post-Impressionism", "Realism", "Rococo", "Romanticism", "Symbolism", "Synthetic Cubism", "Ukiyo-e"] as const;

export type StyleGroup = "technique" | "subject" | "movement";

const TECHNIQUES = new Set(TECHNIQUE_STYLES.map((style) => style.toLowerCase()));
const MOVEMENTS = new Set(MOVEMENT_STYLES.map((style) => style.toLowerCase()));

/** Which group a style belongs to. A style on neither list (older works carry some) counts as subject, as the form shows it. */
export function styleGroupOf(style: string): StyleGroup {
  const key = style.trim().toLowerCase();
  if (TECHNIQUES.has(key)) return "technique";
  if (MOVEMENTS.has(key)) return "movement";
  return "subject";
}
