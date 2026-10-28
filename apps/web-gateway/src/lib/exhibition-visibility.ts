import { canViewExhibition, type Exhibition, type ExhibitionAudience } from "@atelier/contracts";

export interface ExhibitionViewer { audience: ExhibitionAudience; artistId?: string }
type Room = Pick<Exhibition, "type" | "status" | "creatorId" | "id">;

export interface VisibilityLookups {
  isAcceptedMember: (exhibitionId: string, artistId: string) => Promise<boolean>;
  isHostSuspended: (hostId: string) => Promise<boolean>;
}

/**
 * Who may open an exhibition. Admin-run and curated rooms depend on the viewer's role only. A private room also depends on
 * who is looking (its host, an accepted member) and hides from the public while its host's account is suspended; each lookup
 * only happens when it can change the answer.
 */
export async function canViewForViewer(exhibition: Room, viewer: ExhibitionViewer, lookups: VisibilityLookups): Promise<boolean> {
  if (exhibition.type !== "private") return canViewExhibition(exhibition, viewer.audience);
  if (viewer.audience === "admin") return true;
  const isHost = viewer.audience === "artist" && viewer.artistId === exhibition.creatorId;
  if (!isHost && exhibition.status === "published") return !(await lookups.isHostSuspended(exhibition.creatorId));
  const mayBeMember = viewer.audience === "artist" && !!viewer.artistId && !isHost && (exhibition.status === "artists" || exhibition.status === "archived");
  const acceptedMember = mayBeMember ? await lookups.isAcceptedMember(exhibition.id, viewer.artistId!) : false;
  return canViewExhibition(exhibition, viewer.audience, { artistId: viewer.artistId, acceptedMember });
}

/**
 * Drops the private rooms whose host is suspended; every other room passes untouched and costs no lookup. Each host is asked
 * about once, and a lookup that fails hides that host's rooms (never shows them) without affecting the rest.
 */
export async function withVisibleHosts<T extends Pick<Exhibition, "type" | "creatorId">>(items: T[], isHostSuspended: (hostId: string) => Promise<boolean>): Promise<T[]> {
  const hosts = [...new Set(items.filter(item => item.type === "private").map(item => item.creatorId))];
  const hidden = new Set<string>();
  await Promise.all(hosts.map(async host => { if (await isHostSuspended(host).catch(() => true)) hidden.add(host); }));
  return items.filter(item => item.type !== "private" || !hidden.has(item.creatorId));
}
