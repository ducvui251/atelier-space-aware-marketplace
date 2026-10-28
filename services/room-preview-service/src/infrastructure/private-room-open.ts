import { privateGroupOpenError, privateGroupRoomCapError, type Exhibition } from "@atelier/contracts";
import { query, transaction } from "@atelier/persistence";
import { ContributionError } from "./public-exhibition.ts";
import { countOpenPrivateRooms, updateExhibition } from "./exhibition-repository.ts";

type Patch = Parameters<typeof updateExhibition>[1];
type Dependencies = { query: typeof query; transaction: typeof transaction; updateExhibition: (id: string, patch: Patch, client?: unknown) => Promise<Exhibition | null> };
const defaults: Dependencies = { query, transaction, updateExhibition: updateExhibition as Dependencies["updateExhibition"] };

/**
 * Opens a private room (for its members or for everyone) with its rules checked under locks: the host's lock, shared with room
 * creation, so the cap of open rooms cannot be passed by two requests at once; and the room's own lock, so the members cannot
 * change between the check and the update. Only a draft or archived room is checked; switching audience between the two open
 * stages changes nothing the rules look at.
 */
export async function openPrivateRoom(room: { id: string; creatorId: string }, patch: Patch, dependencies: Dependencies = defaults): Promise<Exhibition | null> {
  const { query: execute, transaction: atomic, updateExhibition: update } = dependencies;
  return atomic(async client => {
    await execute(`select pg_advisory_xact_lock(hashtext($1))`, [`private-rooms:${room.creatorId}`], client);
    const [current] = await execute<{ status: string }>(`select status from room_preview.exhibitions where id::text = $1 for update`, [room.id], client);
    if (!current) throw new ContributionError(404, "Exhibition not found");
    if (current.status === "draft" || current.status === "archived") {
      const [{ count }] = await execute<{ count: number }>(`select count(*)::int as count from room_preview.exhibition_members where exhibition_id::text = $1 and status = 'accepted'`, [room.id], client);
      const notReady = privateGroupOpenError({ acceptedMembers: count });
      if (notReady) throw new ContributionError(409, notReady);
    }
    if (current.status === "archived") {
      const full = privateGroupRoomCapError(await countOpenPrivateRooms(room.creatorId, { query: execute }, client, room.id));
      if (full) throw new ContributionError(409, full);
    }
    return update(room.id, patch, client);
  });
}
