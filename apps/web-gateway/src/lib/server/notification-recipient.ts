import type { NotificationRecipient } from "@/lib/gateway/clients/recommendation.client";

/** Artists are notified under their artist id, everyone else under their user id. Admins have their own feed. */
export function notificationRecipient(user: { id: string; role: string; artistId?: string | null }): NotificationRecipient | null {
  if (user.role === "artist") return user.artistId ? { recipientKind: "artist", recipientId: user.artistId } : null;
  if (user.role === "admin") return null;
  return { recipientKind: "buyer", recipientId: user.id };
}
