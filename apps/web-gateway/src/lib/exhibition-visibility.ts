import { canViewExhibition, type Exhibition, type ExhibitionAudience } from "@atelier/contracts";

export interface ExhibitionViewer { audience: ExhibitionAudience; artistId?: string }
type Room = Pick<Exhibition, "type" | "status" | "creatorId" | "creatorType" | "id">;
const hasArtistHost = (room: Pick<Room, "type" | "creatorType">) => room.type === "private" || room.type === "public" && room.creatorType === "artist";

export interface VisibilityLookups {
  isAcceptedMember: (exhibitionId: string, artistId: string) => Promise<boolean>;
  isHostSuspended: (hostId: string) => Promise<boolean>;
}

/**
 * Artist-hosted groups are visible to their host. Published rooms and open calls hide a suspended host's group.
 * An invite-only room also checks membership while closed to visitors.
 */
export async function canViewForViewer(exhibition: Room, viewer: ExhibitionViewer, lookups: VisibilityLookups): Promise<boolean> {
  if (viewer.audience === "admin") return true;
  if (!hasArtistHost(exhibition)) return canViewExhibition(exhibition, viewer.audience);
  const isHost = viewer.audience === "artist" && viewer.artistId === exhibition.creatorId;
  if (isHost) return true;
  if (exhibition.status === "published" || exhibition.type === "public") {
    return canViewExhibition(exhibition, viewer.audience) && !(await lookups.isHostSuspended(exhibition.creatorId));
  }
  const mayBeMember = viewer.audience === "artist" && !!viewer.artistId && (exhibition.status === "artists" || exhibition.status === "archived");
  const acceptedMember = mayBeMember ? await lookups.isAcceptedMember(exhibition.id, viewer.artistId!) : false;
  return canViewExhibition(exhibition, viewer.audience, { artistId: viewer.artistId, acceptedMember });
}

/**
 * Drops the group rooms whose artist host is suspended. Each host is asked
 * about once, and a lookup that fails hides that host's rooms (never shows them) without affecting the rest.
 */
export async function withVisibleHosts<T extends Pick<Room, "type" | "creatorId" | "creatorType">>(items: T[], isHostSuspended: (hostId: string) => Promise<boolean>): Promise<T[]> {
  const hosts = [...new Set(items.filter(hasArtistHost).map(item => item.creatorId))];
  const hidden = new Set<string>();
  await Promise.all(hosts.map(async host => { if (await isHostSuspended(host).catch(() => true)) hidden.add(host); }));
  return items.filter(item => !hasArtistHost(item) || !hidden.has(item.creatorId));
}
