import { PRIVATE_GROUP_MAX_MEMBERS, privateGroupOpenError, type Exhibition, type ExhibitionMember, type ExhibitionType } from "@atelier/contracts";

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

export function exhibitionTypeOptions(role: "admin" | "artist"): { type: "individual" | "public" | "private"; title: string; description: string }[] {
  const curated = { type: "individual" as const, title: "Curated Exhibition", description: "Choose your images and arrange the gallery yourself." };
  return role === "admin"
    ? [curated, { type: "public", title: "Group Exhibition", description: "Design a themed gallery where verified artists contribute their artworks." }]
    : [curated, { type: "private", title: "Group exhibition", description: "Invite up to 5 artists. Each adds their own artworks; you run the room and decide when everyone can see it." }];
}

/**
 * How an AI exhibition of this type is filled, or null when there is none: a curated room is hung by hand, a public group
 * room is an open call, and a private group room can never be AI (see `aiExhibitionCreateError`).
 */
export function aiFillModeFor(type: "individual" | "public" | "private"): "manual" | "open_call" | null {
  return type === "individual" ? "manual" : type === "public" ? "open_call" : null;
}

/** Where Edit goes: the host of a private room and everyone running a curated room use the editor; artists adding to a group room use the contribution page. */
export function exhibitionEditHref(exhibition: Pick<Exhibition, "id" | "type" | "creatorId">, viewer: { role?: string; artistId?: string }): string {
  const id = encodeURIComponent(exhibition.id);
  if (viewer.role === "artist" && exhibition.type === "public") return `/exhibitions/contribute/${id}`;
  if (viewer.role === "artist" && exhibition.type === "private" && exhibition.creatorId !== viewer.artistId) return `/exhibitions/contribute/${id}`;
  return `/exhibitions/manage/${id}`;
}

/** Who may pick an exhibition's music from the manager: an admin anywhere, an artist for their own curated or private-group rooms (a group exhibition is set up by the admin, so the gateway refuses artists there). */
export function canSetMusic(exhibition: Pick<Exhibition, "type" | "creatorId">, viewer: { role?: string; artistId?: string }): boolean {
  if (viewer.role === "admin") return true;
  return viewer.role === "artist" && exhibition.type !== "public" && exhibition.creatorId === viewer.artistId;
}

export const exhibitionTypeLabel = (type?: ExhibitionType) => (type === "private" || type === "public" ? "Group Exhibition" : "Curated Exhibition");

export const exhibitionStatusLabel = (exhibition: Pick<Exhibition, "type" | "status">) =>
  exhibition.status === "artists" ? (exhibition.type === "private" ? "Open for members" : "Open for Artists") : exhibition.status;

export function publishOptions(type: ExhibitionType): { status: "artists" | "published"; label: string; message: string }[] {
  return type === "private"
    ? [{ status: "artists", label: "Open for members", message: "Exhibition opened for members." }, { status: "published", label: "Open for everyone", message: "Exhibition opened for everyone." }]
    : [{ status: "artists", label: "Open for Artists", message: "Exhibition opened for artists." }, { status: "published", label: "Open for Everyone", message: "Exhibition opened for everyone." }];
}
