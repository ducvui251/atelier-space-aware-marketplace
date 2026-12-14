import { moodLabel } from "@atelier/contracts";
/** style, color, orientation, edition, availability, size and price hold one value or several separated by commas. */
export interface ArtworkFilterQuery {
  q?: string;
  style?: string;
  color?: string;
  orientation?: string;
  edition?: string;
  availability?: string;
  size?: string;
  /** Price bucket values (see PRICE_BUCKETS). */
  price?: string;
  /** A custom price range in dollars; either end may be missing. */
  priceMin?: string;
  priceMax?: string;
  /** "yes" = only works that hang in an exhibition (they have Explore more). */
  exhibition?: string;
  /** The tab: "ai" = Made with AI; anything else (or nothing) = Original works. */
  kind?: string;
  /** A mood slug (Calm, Warm…): only works with that mood, closest fit first. */
  mood?: string;
  page?: string;
}

export const ARTWORKS_PAGE_SIZE = 18;

const QUERY_KEYS = ["q", "style", "color", "orientation", "edition", "availability", "size", "price", "priceMin", "priceMax", "exhibition", "kind", "mood", "page"] as const;

/** The two tabs on /artworks. Original works is the default and has no `kind` in the URL. */
export const ARTWORK_TABS = [
  { kind: undefined, label: "Original works" },
  { kind: "ai", label: "Made with AI" },
] as const;

/** The filters in a URL's search params (any `get(name)`), trimmed, blanks dropped. One reader for the server page, the search API and the browser. */
export function queryFromParams(get: (name: string) => string | null | undefined): ArtworkFilterQuery {
  const query: ArtworkFilterQuery = {};
  for (const key of QUERY_KEYS) {
    const value = get(key)?.trim();
    if (value) query[key] = value;
  }
  return query;
}

/** A positive whole page number; anything else is page 1. */
export function toPageNumber(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

/** The query as a URL query string ("" when nothing is chosen); page 1 is the default and left out. */
export function searchString(query: ArtworkFilterQuery): string {
  const params = new URLSearchParams();
  for (const key of QUERY_KEYS) {
    const value = query[key];
    if (value && !(key === "page" && value === "1")) params.set(key, value);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** The catalog search a query stands for, shared by the page's first render and the in-place updates so both always agree. */
export function catalogSearchFor(query: ArtworkFilterQuery, page: number) {
  return {
    q: query.q,
    style: query.style,
    color: query.color,
    orientation: query.orientation,
    edition: query.edition,
    availability: query.availability,
    size: query.size,
    priceRanges: priceRangesParam(query),
    inExhibition: query.exhibition === "yes" ? ("true" as const) : undefined,
    kind: query.kind === "ai" ? ("ai" as const) : ("human" as const),
    mood: query.mood,
    page,
    limit: ARTWORKS_PAGE_SIZE,
    exploreFirst: "true" as const,
  };
}

export type FilterOption = { value: string; label: string; /** Works behind this value, when known. */ count?: number };

/** Distinct values across artworks, sorted; runs on the server so the page ships option lists, not the catalog. */
export function deriveOptions<T>(artworks: T[], pick: (artwork: T) => string[]): FilterOption[] {
  const values = new Set<string>();
  for (const artwork of artworks) for (const value of pick(artwork)) values.add(value);
  return [...values].sort((a, b) => a.localeCompare(b)).map((value) => ({ value, label: value }));
}

/** Like deriveOptions, but with how many works each value has, most common first: a long list then opens on what people actually find. */
export function deriveCountedOptions<T>(artworks: T[], pick: (artwork: T) => string[]): FilterOption[] {
  const counts = new Map<string, number>();
  for (const artwork of artworks) for (const value of new Set(pick(artwork))) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts]
    .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))
    .map(([value, count]) => ({ value, label: value, count }));
}

export const ORIENTATION_OPTIONS: FilterOption[] = [
  { value: "landscape", label: "Landscape" },
  { value: "portrait", label: "Portrait" },
  { value: "square", label: "Square" },
];

export const EDITION_OPTIONS: FilterOption[] = [
  { value: "original", label: "Original" },
  { value: "limited-edition", label: "Limited edition" },
];

export const AVAILABILITY_OPTIONS: FilterOption[] = [
  { value: "available", label: "Available" },
  { value: "reserved", label: "Reserved" },
  { value: "sold", label: "Sold" },
];

/** By a work's longest side; the catalog applies the same cut-offs. */
export const SIZE_OPTIONS: FilterOption[] = [
  { value: "small", label: "Small < 50cm" },
  { value: "medium", label: "Medium 51cm – 100cm" },
  { value: "large", label: "Large 101cm – 150cm" },
  { value: "xl", label: "Extra Large 151cm +" },
];

/** Ranges touch at their ends (inclusive), so no price falls between two of them. `range` is "min-max", an empty end is open. */
export const PRICE_BUCKETS: { value: string; label: string; range: string }[] = [
  { value: "under-250", label: "Under $250", range: "0-250" },
  { value: "250-500", label: "$250 – $500", range: "250-500" },
  { value: "500-1000", label: "$500 – $1,000", range: "500-1000" },
  { value: "1000-2000", label: "$1,000 – $2,000", range: "1000-2000" },
  { value: "over-2000", label: "Over $2,000", range: "2000-" },
];

/** "a,b" -> ["a", "b"]; blanks dropped. */
export function listOf(value: string | undefined): string[] {
  return (value ?? "").split(",").map((part) => part.trim()).filter(Boolean);
}

/** Adds the value to a comma list or removes it; undefined when the list becomes empty, so the URL parameter disappears. */
export function toggleListValue(value: string | undefined, item: string): string | undefined {
  const items = listOf(value);
  const next = items.includes(item) ? items.filter((entry) => entry !== item) : [...items, item];
  return next.length ? next.join(",") : undefined;
}

function customPrice(query: Pick<ArtworkFilterQuery, "priceMin" | "priceMax">): string | undefined {
  const min = query.priceMin?.trim() ? Number(query.priceMin) : undefined;
  const max = query.priceMax?.trim() ? Number(query.priceMax) : undefined;
  if ((min !== undefined && !Number.isFinite(min)) || (max !== undefined && !Number.isFinite(max))) return undefined;
  if (min === undefined && max === undefined) return undefined;
  if (min !== undefined && max !== undefined && min > max) return undefined;
  return `${min ?? ""}-${max ?? ""}`;
}

/** Why a typed price range cannot be applied; undefined when it can. */
export function priceRangeError(min: string, max: string): string | undefined {
  return min && max && Number(min) > Number(max) ? "Min must not be higher than Max." : undefined;
}

/** The `priceRanges` the catalog understands: the chosen buckets plus a custom range, as alternatives. Shared by the server page and the client. */
export function priceRangesParam(query: Pick<ArtworkFilterQuery, "price" | "priceMin" | "priceMax">): string | undefined {
  const custom = customPrice(query);
  const ranges = [
    ...listOf(query.price).flatMap((value) => PRICE_BUCKETS.find((bucket) => bucket.value === value)?.range ?? []),
    ...(custom ? [custom] : []),
  ];
  return ranges.length ? ranges.join(",") : undefined;
}

/** The catalog's colour names and the swatch each one is drawn with. scripts/artwork-colors.mjs, which fills the catalog's colours from the artwork images, uses the same list. */
export const COLOR_PALETTE: [string, string][] = [
  ["Black", "#111111"], ["Brown", "#7a4b2a"], ["Red", "#c1272d"], ["Orange", "#e07a1f"], ["Yellow", "#f2c230"], ["Pink", "#e58fb0"],
  ["Purple", "#7b4aa3"], ["Navy", "#1f2a5c"], ["Blue", "#2f6fd0"], ["Light blue", "#8fc3e8"], ["Teal", "#2a8a8a"], ["Green", "#3f7d4e"],
  ["Olive", "#7b8a3a"], ["Grey", "#9b9b9b"], ["Beige", "#d8c3a0"], ["White", "#f7f5f0"],
];
const SWATCHES = new Map(COLOR_PALETTE);
/** Typed colours ("brown, light blue") to palette names, any case, each once; names outside the palette come back in `unknown`. */
export function normalizeColors(text: string): { colors: string[]; unknown: string[] } {
  const colors: string[] = [], unknown: string[] = [];
  for (const entry of text.split(",").map((part) => part.trim()).filter(Boolean)) {
    const match = COLOR_PALETTE.find(([name]) => name.toLowerCase() === entry.toLowerCase());
    if (!match) unknown.push(entry);
    else if (!colors.includes(match[0])) colors.push(match[0]);
  }
  return { colors, unknown };
}

export function colorSwatch(name: string): string {
  return SWATCHES.get(name) ?? "#bdbdbd";
}

export interface FilterChipItem {
  key: string;
  label: string;
  /** The query change that removes just this chip. */
  remove: Partial<Record<keyof ArtworkFilterQuery, string | undefined>>;
}

const money = (value: string) => `$${Number(value).toLocaleString("en-US")}`;
const labelFrom = (options: FilterOption[]) => (value: string) => options.find((option) => option.value === value)?.label ?? value;

/** One chip for every chosen value, in the order the filter groups appear. */
export function activeFilterChips(query: ArtworkFilterQuery): FilterChipItem[] {
  const chips: FilterChipItem[] = [];
  if (query.q?.trim()) chips.push({ key: "q", label: `“${query.q.trim()}”`, remove: { q: undefined } });
  const group = (field: "style" | "color" | "orientation" | "size" | "edition" | "availability", labelOf: (value: string) => string) => {
    for (const value of listOf(query[field])) chips.push({ key: `${field}:${value}`, label: labelOf(value), remove: { [field]: toggleListValue(query[field], value) } });
  };
  group("style", (value) => value);
  group("color", (value) => value);
  group("orientation", labelFrom(ORIENTATION_OPTIONS));
  group("size", labelFrom(SIZE_OPTIONS));
  for (const value of listOf(query.price)) {
    const bucket = PRICE_BUCKETS.find((entry) => entry.value === value);
    if (bucket) chips.push({ key: `price:${value}`, label: bucket.label, remove: { price: toggleListValue(query.price, value) } });
  }
  if (customPrice(query)) {
    const min = query.priceMin?.trim() ? money(query.priceMin) : undefined;
    const max = query.priceMax?.trim() ? money(query.priceMax) : undefined;
    chips.push({ key: "price-range", label: min && max ? `${min} – ${max}` : min ? `From ${min}` : `Up to ${max}`, remove: { priceMin: undefined, priceMax: undefined } });
  }
  group("edition", labelFrom(EDITION_OPTIONS));
  group("availability", labelFrom(AVAILABILITY_OPTIONS));
  if (query.exhibition === "yes") chips.push({ key: "exhibition", label: "In an exhibition", remove: { exhibition: undefined } });
  const mood = query.mood ? moodLabel(query.mood.toLowerCase()) : undefined;
  if (mood) chips.push({ key: "mood", label: `Mood: ${mood}`, remove: { mood: undefined } });
  return chips;
}
