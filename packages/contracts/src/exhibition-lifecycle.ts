import type { Exhibition } from "./index.ts";

export type ExhibitionAudience = "public" | "artist" | "admin";

/** Artist audience means a signed-in artist whose profile is verified. */
export function canViewExhibition(exhibition: Pick<Exhibition, "status" | "type">, audience: ExhibitionAudience) {
  return audience === "admin" || exhibition.status === "published" ||
    (exhibition.type === "public" && exhibition.status === "artists" && audience === "artist");
}

export function exhibitionTransitionError(exhibition: Pick<Exhibition, "status" | "type">, next: Exhibition["status"]): string | null {
  if (next === "artists" && exhibition.type !== "public") return "Only group exhibitions can open for artists";
  if (next === exhibition.status) return null;
  if (exhibition.type !== "public") return null;
  const allowed: Record<Exhibition["status"], Exhibition["status"][]> = {
    draft: ["artists", "published"], artists: ["published", "archived"], published: ["artists", "archived"], archived: ["artists", "published"],
  };
  return allowed[exhibition.status].includes(next) ? null : "Choose an artist-only or public audience for this exhibition";
}
