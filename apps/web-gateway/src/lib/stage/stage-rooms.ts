/** Arch opening as fractions of the 16:9 photo frame. */
export type ArchBox = { cx: number; cy: number; w: number; h: number };

export type StageRoom = {
  id: "home" | "artworks" | "artists" | "exhibitions" | "rooms" | "collections";
  route: "/" | "/artworks" | "/artists" | "/exhibitions" | "/rooms" | "/collections";
  label: string;
  /** Path stem under /public, e.g. "/stage/home" -> /stage/home-1280.avif. */
  image: string;
  arch: ArchBox;
  kicker: string;
  title: string;
  text: string;
  /** href null = the exhibition door (opens the 3D viewer), not a route. */
  cta: { label: string; href: string | null };
};

export const STAGE_WIDTHS = [1280, 1920] as const;

// Each arch box was measured on the 10% grid sheet (scripts/stage-grid-sheet.mjs)
// and must be re-measured whenever the room photos change.
export const STAGE_ROOMS: readonly StageRoom[] = [
  {
    id: "home",
    route: "/",
    label: "Home",
    image: "/stage/home",
    arch: { cx: 0.5, cy: 0.445, w: 0.14, h: 0.39 },
    kicker: "Original art, verified",
    title: "Art that belongs in your space.",
    text: "Original and limited-edition works, selected around your taste, space, and budget.",
    cta: { label: "Walk in", href: "/artworks" },
  },
  {
    id: "artworks",
    route: "/artworks",
    label: "Artworks",
    image: "/stage/artworks",
    arch: { cx: 0.505, cy: 0.47, w: 0.1, h: 0.3 },
    kicker: "The collection",
    title: "Every wall, a different hand.",
    text: "Browse verified originals and limited editions. Filters and prices stay in plain, readable 2D.",
    cta: { label: "Continue", href: "/artists" },
  },
  {
    id: "artists",
    route: "/artists",
    label: "Artists",
    image: "/stage/artists",
    arch: { cx: 0.5, cy: 0.47, w: 0.106, h: 0.38 },
    kicker: "The makers",
    title: "Meet the people behind the work.",
    text: "Every artist is admin-verified. Step closer to see their wall.",
    cta: { label: "Continue", href: "/exhibitions" },
  },
  {
    id: "exhibitions",
    route: "/exhibitions",
    label: "Exhibitions",
    image: "/stage/exhibitions",
    arch: { cx: 0.5, cy: 0.47, w: 0.113, h: 0.354 },
    kicker: "Walk the show",
    title: "Open the last door.",
    text: "Published 3D exhibitions. This door opens into the full walkable viewer.",
    cta: { label: "Enter exhibition", href: null },
  },
  // Rooms and Collections reuse the Artworks and Artists stills until their own photos are made (arch boxes are those photos').
  {
    id: "rooms",
    route: "/rooms",
    label: "Rooms",
    image: "/stage/artworks",
    arch: { cx: 0.505, cy: 0.47, w: 0.1, h: 0.3 },
    kicker: "See it at home",
    title: "See it against your walls.",
    text: "Choose a room, pick an artwork, and adjust the scale to picture it before you buy.",
    cta: { label: "Continue", href: "/collections" },
  },
  {
    id: "collections",
    route: "/collections",
    label: "Collections",
    image: "/stage/artists",
    arch: { cx: 0.5, cy: 0.47, w: 0.106, h: 0.38 },
    kicker: "The editors' hand",
    title: "Curated, one wall at a time.",
    text: "Hand-picked groupings by a small editorial team. Open one to see its works.",
    cta: { label: "Explore artworks", href: "/artworks" },
  },
];

/** Exact pathname match only — detail pages like /artworks/abc are not stage rooms. */
export function roomIndexForPath(pathname: string): number | null {
  const i = STAGE_ROOMS.findIndex((r) => r.route === pathname);
  return i < 0 ? null : i;
}

/** An exhibition's own landing page (/exhibitions/<slug>): not a room of the walk, but it wears the same glass over the exhibitions photo. */
export function isGlassLanding(pathname: string): boolean {
  const m = /^\/exhibitions\/([^/]+)$/.exec(pathname);
  return m !== null && m[1] !== "manage" && m[1] !== "demo";
}

/** The room photo behind a glass page: one of the four stills in public/stage. */
export type GlassPhoto = "home" | "artworks" | "artists" | "exhibitions";

// Customer pages that wear the glass over a room photo; anchored, so a deeper segment (/artworks/a/b) never matches.
const GLASS_PAGES: readonly [RegExp, GlassPhoto][] = [
  [/^\/(artworks|collections)\/[^/]+$/, "artworks"],
  [/^\/artists\/[^/]+$/, "artists"],
  [/^\/(cart|checkout|checkout\/success|orders|saved)$/, "home"],
  [/^\/(account|login|signup|forgot-password)$/, "exhibitions"],
];

/** The photo a customer page (detail, cart, login, ...) draws behind its glass sheet, or null: stage rooms, /artist, /admin and exhibitions have their own look. */
export function glassPageBackdrop(pathname: string): GlassPhoto | null {
  return GLASS_PAGES.find(([re]) => re.test(pathname))?.[1] ?? null;
}

/** full = play the walk-through, fade = plain cross-fade, off = no stage at all. */
export function stageCapability(env: {
  reducedMotion: boolean;
  saveData: boolean;
  effectiveType?: string;
}): "full" | "fade" | "off" {
  if (env.effectiveType === "2g" || env.effectiveType === "slow-2g") return "off";
  return env.reducedMotion || env.saveData ? "fade" : "full";
}
