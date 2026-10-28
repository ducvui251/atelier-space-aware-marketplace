import { exhibitionNotice } from "@/lib/exhibition-notice";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import type { AdminNotification } from "@atelier/contracts";
import { getAuthUser } from "@/lib/server/auth";
import { notificationRecipient } from "@/lib/server/notification-recipient";
import { json, errorResponse } from "@/lib/server/respond";
import { findArtwork } from "@/lib/gateway/clients/artwork.client";
import { getAccountNames, listUserNotifications } from "@/lib/gateway/clients/recommendation.client";

const TIMEOUT_MS = 3000;

/** The signed-in artist's or customer's bell feed, rendered into the same shape the admin bell uses. */
export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Sign in to see notifications", 401);
  const who = notificationRecipient(user);
  if (!who) return json({ items: [] });
  const correlationId = randomUUID();

  let raw;
  try {
    raw = await listUserNotifications(who, TIMEOUT_MS, correlationId);
  } catch {
    return errorResponse("Notifications are unavailable", 503);
  }

  const followerIds = [...new Set(raw.items.filter((n) => n.type === "new_follower").map((n) => String(n.data.buyerId)))];
  const names = followerIds.length ? await getAccountNames(followerIds, TIMEOUT_MS, correlationId).catch(() => ({ items: [] })) : { items: [] };
  const nameById = new Map(names.items.map((n) => [n.id, n.fullName]));

  // A new-artwork notice only stands while the artwork is verified: if it was
  // since sent back to review (the artist edited it) or removed, hide the notice.
  const artworkIds = [...new Set(raw.items.filter((n) => n.type === "new_artwork").map((n) => String(n.data.artworkId)))];
  const hidden = new Set<string>();
  await Promise.all(
    artworkIds.map(async (id) => {
      const artwork = await findArtwork(id, { timeoutMs: TIMEOUT_MS, correlationId }).catch(() => undefined); // undefined = lookup failed, keep the notice
      if (artwork === null || (artwork && artwork.verificationStatus !== "verified")) hidden.add(id);
    }),
  );
  const visible = raw.items.filter((n) => n.type !== "new_artwork" || !hidden.has(String(n.data.artworkId)));

  const items: AdminNotification[] = visible.map((n) => {
    const base = { id: n.id, type: n.type, createdAt: n.createdAt, ...(n.readAt ? { readAt: n.readAt } : {}) };
    if (n.type === "exhibition_artwork_removed") {
      const reason = n.data.reasonCode === "UNSUITABLE_POSITION" ? "Vị trí không phù hợp" : "Tranh không phù hợp";
      return { ...base, title: `Tranh đã được gỡ: ${String(n.data.artworkTitle)}`, body: `${String(n.data.exhibitionTitle)} · ${String(n.data.slotId)} · ${reason}. ${n.data.note ? String(n.data.note) + ". " : ""}${String(n.data.guidance)}`, link: `/exhibitions/manage/${String(n.data.exhibitionId)}` };
    }
    const exhibition = exhibitionNotice(n.type, n.data);
    if (exhibition) return { ...base, ...exhibition };
    if (n.type === "new_follower") {
      return { ...base, title: `${nameById.get(String(n.data.buyerId)) ?? "Someone"} started following you`, link: "/artist/analytics" };
    }
    if (n.type === "new_artwork") {
      return { ...base, title: `New artwork by ${String(n.data.artistName)}`, body: `"${String(n.data.title)}"`, link: `/artworks/${String(n.data.artworkId)}` };
    }
    if (n.type === "complaint_resolved") {
      const note = n.data.note ? String(n.data.note) : undefined;
      return { ...base, title: n.data.status === "rejected" ? "Your report was rejected" : "Your report was resolved", ...(note ? { body: note } : {}), ...(n.data.orderId ? { link: "/orders" } : {}) }; // no order (artwork report): the bell falls back to its default link
    }
    return { ...base, title: "Notification" };
  });
  return json({ items });
}
