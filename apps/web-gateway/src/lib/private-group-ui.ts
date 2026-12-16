import { isGroupExhibition, PRIVATE_GROUP_MAX_MEMBERS, privateGroupOpenError, type Exhibition, type ExhibitionMember, type ExhibitionType } from "@atelier/contracts";

/** The host plus everyone invited or joined. */
export const seatsUsed = (members: Pick<ExhibitionMember, "status">[]) => 1 + members.filter(member => member.status === "invited" || member.status === "accepted").length;

export const seatLabel = (used: number) => `${used} of ${PRIVATE_GROUP_MAX_MEMBERS} seats used`;

type MemberIcon = "clock" | "check" | "x" | "minus" | "log-out";
const MEMBER_STATUS: Record<ExhibitionMember["status"], { icon: MemberIcon; label: string }> = {
  invited: { icon: "clock", label: "Invited" },
  accepted: { icon: "check", label: "Joined" },
  declined: { icon: "x", label: "Declined" },
  removed: { icon: "minus", label: "Removed" },
  left: { icon: "log-out", label: "Left" },
};
export const memberStatusView = (status: ExhibitionMember["status"]) => MEMBER_STATUS[status];

/** The room opens once at least one artist besides the host has joined. */
export const canOpenRoom = (acceptedMembers: number) => privateGroupOpenError({ acceptedMembers }) === null;

export const exhibitionTypeOptions = [
  { type: "individual", title: "Curated Exhibition", description: "Choose your images and arrange the gallery yourself." },
  { type: "private", title: "Group Exhibition", description: "Design a themed gallery and invite verified artists to contribute their artworks." },
  { type: "public", title: "Open-call Group Exhibition", description: "Design a themed gallery open to contributions from verified artists." },
] as const;

/**
 * How an AI exhibition of this type is filled, or null when there is none: a curated room is hung by hand, a public group
 * room is an open call, and a private group room can never be AI (see `aiExhibitionCreateError`).
 */
export function aiFillModeFor(type: "individual" | "public" | "private"): "manual" | "open_call" | null {
  return type === "individual" ? "manual" : type === "public" ? "open_call" : null;
}

/** Hosts edit the room and other artists open the contribution editor. */
export function exhibitionEditHref(exhibition: Pick<Exhibition, "id" | "type" | "creatorId" | "creatorType">, viewer: { role?: string; artistId?: string }): string {
  const id = encodeURIComponent(exhibition.id);
  if (viewer.role === "artist" && isGroupExhibition(exhibition.type) && !canManageRoom(exhibition, viewer)) return `/exhibitions/contribute/${id}`;
  return `/exhibitions/manage/${id}`;
}

/** Admins and the artist who owns the room can change its settings. */
export function canManageRoom(exhibition: Pick<Exhibition, "creatorId" | "creatorType">, viewer: { role?: string; artistId?: string }): boolean {
  if (viewer.role === "admin") return true;
  return viewer.role === "artist" && exhibition.creatorType === "artist" && exhibition.creatorId === viewer.artistId;
}

export const exhibitionTypeLabel = (type?: ExhibitionType) => (type === "private" || type === "public" ? "Group Exhibition" : "Curated Exhibition");

export const exhibitionStatusLabel = (exhibition: Pick<Exhibition, "type" | "status">) =>
  exhibition.status === "artists" ? (exhibition.type === "private" ? "Open for members" : "Open for Artists") : exhibition.status;

export function publishOptions(type: ExhibitionType): { status: "artists" | "published"; label: string; message: string }[] {
  return type === "private"
    ? [{ status: "artists", label: "Open for members", message: "Exhibition opened for members." }, { status: "published", label: "Open for everyone", message: "Exhibition opened for everyone." }]
    : [{ status: "artists", label: "Open for Artists", message: "Exhibition opened for artists." }, { status: "published", label: "Open for Everyone", message: "Exhibition opened for everyone." }];
}
