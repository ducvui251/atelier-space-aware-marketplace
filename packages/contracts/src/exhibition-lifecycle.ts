import type { Exhibition } from "./index.ts";
import { isGroupExhibition } from "./private-group.ts";

export type ExhibitionAudience = "public" | "artist" | "admin";

/** Who is looking, beyond the role: the signed-in artist and whether they have joined this private room. */
export interface ExhibitionViewerContext { artistId?: string; acceptedMember?: boolean }

type Viewable = Pick<Exhibition, "status" | "type"> & { creatorId?: string };

/**
 * Artist audience means a signed-in artist whose profile is verified. A private room is only for its host and accepted
 * members until the host publishes it; published rooms are for everyone.
 */
export function canViewExhibition(exhibition: Viewable, audience: ExhibitionAudience, viewer: ExhibitionViewerContext = {}) {
  if (audience === "admin" || exhibition.status === "published") return true;
  if (exhibition.type === "private") {
    if (audience !== "artist" || !viewer.artistId) return false;
    if (viewer.artistId === exhibition.creatorId) return true;
    return !!viewer.acceptedMember && (exhibition.status === "artists" || exhibition.status === "archived");
  }
  return exhibition.type === "public" && exhibition.status === "artists" && audience === "artist";
}

export function exhibitionTransitionError(exhibition: Pick<Exhibition, "status" | "type">, next: Exhibition["status"]): string | null {
  if (next === "artists" && !isGroupExhibition(exhibition.type)) return "Only group exhibitions can open for artists";
  if (next === exhibition.status) return null;
  if (!isGroupExhibition(exhibition.type)) return null;
  const allowed: Record<Exhibition["status"], Exhibition["status"][]> = {
    draft: ["artists", "published"], artists: ["published", "archived"], published: ["artists", "archived"], archived: ["artists", "published"],
  };
  return allowed[exhibition.status].includes(next) ? null : "Choose a members-only or public audience for this exhibition";
}
