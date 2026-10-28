/** Who hears about an exhibition event, and under which notification type; null when nobody does. */
export function exhibitionNotificationFor(event: { type: string; payload: unknown }): { recipientId: string; type: string } | null {
  const data = event.payload as { hostId?: string; artistId?: string; removedBy?: string };
  switch (event.type) {
    case "ExhibitionArtworkRemoved": return data.artistId ? { recipientId: data.artistId, type: "exhibition_artwork_removed" } : null;
    case "ExhibitionInvited": return data.artistId ? { recipientId: data.artistId, type: "exhibition_invited" } : null;
    case "ExhibitionInviteResponded": return data.hostId ? { recipientId: data.hostId, type: "exhibition_invite_responded" } : null;
    // Someone who left chose to; only a removal by the host or an admin needs telling.
    case "ExhibitionMemberRemoved": return data.artistId && data.removedBy !== "self" ? { recipientId: data.artistId, type: "exhibition_member_removed" } : null;
    // Admin-run rooms have no host: their "full" event goes to the admin dashboard instead.
    case "ExhibitionFilled": return data.hostId ? { recipientId: data.hostId, type: "exhibition_filled_host" } : null;
    default: return null;
  }
}
