import type { ExhibitionMember, ExhibitionType } from "./index.ts";

/** Host plus invited/accepted artists. */
export const PRIVATE_GROUP_MAX_MEMBERS = 6;
/** Private rooms one artist may host at once (anything not archived). */
export const PRIVATE_GROUP_MAX_OPEN_ROOMS = 3;

export const isGroupExhibition = (type?: ExhibitionType) => type === "public" || type === "private";

export function privateGroupInviteError(input: { seatsUsed: number; hostId: string; artistId: string; existing?: ExhibitionMember["status"] }): string | null {
  if (input.artistId === input.hostId) return "You are already the host of this exhibition";
  if (input.existing === "invited" || input.existing === "accepted") return "This artist is already in the group";
  if (input.seatsUsed >= PRIVATE_GROUP_MAX_MEMBERS) return `A private group has at most ${PRIVATE_GROUP_MAX_MEMBERS} artists, host included`;
  return null;
}

/** The room opens once at least one artist besides the host has joined. */
export function privateGroupOpenError(input: { acceptedMembers: number }): string | null {
  return input.acceptedMembers >= 1 ? null : "Invite at least one artist and wait for them to accept before opening the exhibition";
}

/** `openRooms` is how many private rooms (not archived) the host already has. */
export function privateGroupRoomCapError(openRooms: number): string | null {
  return openRooms >= PRIVATE_GROUP_MAX_OPEN_ROOMS ? `You can host at most ${PRIVATE_GROUP_MAX_OPEN_ROOMS} private group exhibitions at a time; archive or delete one first` : null;
}
