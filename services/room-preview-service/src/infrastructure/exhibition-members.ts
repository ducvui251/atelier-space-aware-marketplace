import { privateGroupInviteError, type Artist, type ExhibitionMember } from "@atelier/contracts";
import { query, transaction } from "@atelier/persistence";
import { requestInternalService } from "@atelier/config/service-client";
import { ContributionError } from "./public-exhibition.ts";
import type { Actor } from "./exhibition-repository.ts";

type Dependencies = { query: typeof query; transaction: typeof transaction; requestInternalService: typeof requestInternalService };
const defaults: Dependencies = { query, transaction, requestInternalService };

type MemberRow = { artist_id: string; status: ExhibitionMember["status"]; invited_at: string; responded_at: string | null };
const mapMember = (row: MemberRow): ExhibitionMember => ({
  artistId: row.artist_id,
  status: row.status,
  invitedAt: row.invited_at,
  ...(row.responded_at ? { respondedAt: row.responded_at } : {}),
});
// ISO text built in SQL: Postgres' own "+00" text reads as "Invalid Date" in a browser.
const isoUtc = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
const MEMBER_COLUMNS = `artist_id::text, status, ${isoUtc("invited_at")} as invited_at, ${isoUtc("responded_at")} as responded_at`;

type Room = { id: string; title: string; exhibition_type: string; status: string; creator_id: string };

/** Locks the room row so two people changing the group at once are handled one after the other. */
async function lockPrivateRoom(execute: typeof query, client: unknown, id: string): Promise<Room> {
  const [room] = await execute<Room>(`select id::text, title, exhibition_type, status, creator_id::text from room_preview.exhibitions where id::text = $1 for update`, [id], client as never);
  if (!room) throw new ContributionError(404, "Exhibition not found");
  if (room.exhibition_type !== "private") throw new ContributionError(400, "Invite-only group exhibition required");
  return room;
}

async function findArtist(request: typeof requestInternalService, id: string, correlationId: string): Promise<Artist> {
  try {
    return await request<Artist>("artist-artwork", `/v1/artist-artwork/artists/${encodeURIComponent(id)}`, { correlationId });
  } catch (error) {
    if ((error as { status?: number }).status === 404) throw new ContributionError(404, "Artist not found");
    throw error;
  }
}

const isEligible = (artist: Artist) => artist.verificationStatus === "verified" && !artist.suspended;

async function findMember(execute: typeof query, client: unknown, id: string, artistId: string) {
  return (await execute<MemberRow>(`select ${MEMBER_COLUMNS} from room_preview.exhibition_members where exhibition_id::text = $1 and artist_id::text = $2`, [id, artistId], client as never))[0];
}

const emit = (execute: typeof query, client: unknown, id: string, correlationId: string) => (type: string, payload: unknown) =>
  execute(`insert into room_preview.event_outbox(event_type, aggregate_id, correlation_id, payload) values ($1,$2::uuid,$3::uuid,$4::jsonb)`, [type, id, correlationId, JSON.stringify(payload)], client as never);

export async function inviteMember(id: string, actor: Actor, artistId: string, correlationId: string, dependencies: Dependencies = defaults): Promise<ExhibitionMember> {
  const { query: execute, transaction: atomic, requestInternalService: request } = dependencies;
  // The artist directory is asked before the room is locked: a slow call must not hold up everyone else in the room.
  const [invitee, inviter] = await Promise.all([
    findArtist(request, artistId, correlationId),
    actor.role === "artist" ? findArtist(request, actor.id, correlationId).catch(() => undefined) : undefined,
  ]);
  return atomic(async client => {
    const room = await lockPrivateRoom(execute, client, id);
    if (actor.role !== "admin" && actor.id !== room.creator_id) throw new ContributionError(403, "Only the host can invite artists");
    if (room.status === "archived") throw new ContributionError(409, "This exhibition is archived");
    // A room open to everyone is closed: a new member could not place anything until the host reopens it for members.
    if (room.status === "published") throw new ContributionError(409, "This exhibition is open to everyone, so no more artists can be invited. Reopen it for members first");
    if (!isEligible(invitee)) throw new ContributionError(403, "Only verified artists can be invited");
    const existing = await findMember(execute, client, id, artistId);
    const [{ count }] = await execute<{ count: number }>(`select count(*)::int as count from room_preview.exhibition_members where exhibition_id::text = $1 and status in ('invited', 'accepted')`, [id], client as never);
    const problem = privateGroupInviteError({ seatsUsed: count + 1, hostId: room.creator_id, artistId, existing: existing?.status });
    if (problem) throw new ContributionError(409, problem);
    const [row] = await execute<MemberRow>(
      `insert into room_preview.exhibition_members(exhibition_id, artist_id, status) values ($1::uuid, $2::uuid, 'invited')
       on conflict (exhibition_id, artist_id) do update set status = 'invited', invited_at = now(), responded_at = null
       returning ${MEMBER_COLUMNS}`, [id, artistId], client as never);
    await emit(execute, client, id, correlationId)("ExhibitionInvited", { exhibitionId: id, exhibitionTitle: room.title, hostId: room.creator_id, hostName: (actor.id === room.creator_id ? inviter?.displayName : undefined) ?? "", artistId });
    return { ...mapMember(row), displayName: invitee.displayName };
  });
}

/** An invitation already holds its seat, so accepting needs no capacity check. Answering again changes nothing. */
export async function respondToInvite(id: string, actor: Actor, accept: boolean, correlationId: string, dependencies: Dependencies = defaults): Promise<ExhibitionMember> {
  const { query: execute, transaction: atomic, requestInternalService: request } = dependencies;
  // Declining must work even when the directory does not answer or the artist is no longer verified; joining needs both.
  let artist: Artist | undefined;
  try { artist = await findArtist(request, actor.id, correlationId); } catch (error) { if (accept) throw error; }
  if (accept && (!artist || !isEligible(artist))) throw new ContributionError(403, "Only verified artists can join");
  return atomic(async client => {
    const room = await lockPrivateRoom(execute, client, id);
    const current = await findMember(execute, client, id, actor.id);
    if (!current) throw new ContributionError(404, "You have not been invited to this exhibition");
    if (current.status !== "invited") {
      // Repeating the answer already given is harmless; any other answer means the invitation is gone (withdrawn, or answered the other way).
      if ((accept && current.status === "accepted") || (!accept && current.status === "declined")) return mapMember(current);
      throw new ContributionError(409, "This invitation is no longer open");
    }
    if (room.status === "archived") throw new ContributionError(409, "This exhibition is archived");
    const [row] = await execute<MemberRow>(`update room_preview.exhibition_members set status = $3, responded_at = now() where exhibition_id::text = $1 and artist_id::text = $2 returning ${MEMBER_COLUMNS}`, [id, actor.id, accept ? "accepted" : "declined"], client as never);
    await emit(execute, client, id, correlationId)("ExhibitionInviteResponded", { exhibitionId: id, exhibitionTitle: room.title, hostId: room.creator_id, artistId: actor.id, artistName: artist?.displayName ?? "", accepted: accept });
    return mapMember(row);
  });
}

/** Host/admin revokes an invitation or removes a member; a member removes themselves ("left"). Their artworks go in the same transaction. */
export async function removeMember(id: string, actor: Actor, artistId: string, correlationId: string, dependencies: Dependencies = defaults): Promise<{ removed: true }> {
  const { query: execute, transaction: atomic } = dependencies;
  return atomic(async client => {
    const room = await lockPrivateRoom(execute, client, id);
    if (artistId === room.creator_id) throw new ContributionError(400, "The host cannot be removed from their own exhibition");
    const self = actor.role === "artist" && actor.id === artistId;
    if (!self && actor.role !== "admin" && actor.id !== room.creator_id) throw new ContributionError(403, "Only the host can remove members");
    const current = await findMember(execute, client, id, artistId);
    if (!current) throw new ContributionError(404, "Member not found");
    if (current.status !== "invited" && current.status !== "accepted") return { removed: true };
    // Leaving takes the member's works down with them, which would change a room the public is already looking at. The host (or admin) can still remove them.
    if (self && current.status === "accepted" && room.status === "published") throw new ContributionError(409, "This exhibition is open to everyone, so a member cannot leave now. Ask the host to reopen it for members first");
    const wasInvited = current.status === "invited";
    const gone = await execute(`delete from room_preview.exhibition_placements where exhibition_id::text = $1 and contributor_id::text = $2 returning id`, [id, artistId], client as never);
    await execute(`update room_preview.exhibition_members set status = $3, responded_at = now() where exhibition_id::text = $1 and artist_id::text = $2 returning ${MEMBER_COLUMNS}`, [id, artistId, self ? "left" : "removed"], client as never);
    await emit(execute, client, id, correlationId)("ExhibitionMemberRemoved", { exhibitionId: id, exhibitionTitle: room.title, hostId: room.creator_id, artistId, removedBy: self ? "self" : actor.role === "admin" ? "admin" : "host", wasInvited, placementsRemoved: gone.length });
    return { removed: true };
  });
}

export async function listMembers(id: string, dependencies: Pick<Dependencies, "query"> = defaults): Promise<ExhibitionMember[]> {
  const rows = await dependencies.query<MemberRow>(`select ${MEMBER_COLUMNS} from room_preview.exhibition_members where exhibition_id::text = $1 order by invited_at`, [id]);
  return rows.map(mapMember);
}

export async function isAcceptedMember(id: string, artistId: string, dependencies: Pick<Dependencies, "query"> = defaults): Promise<boolean> {
  const rows = await dependencies.query(`select 1 from room_preview.exhibition_members where exhibition_id::text = $1 and artist_id::text = $2 and status = 'accepted'`, [id, artistId]);
  return rows.length > 0;
}
