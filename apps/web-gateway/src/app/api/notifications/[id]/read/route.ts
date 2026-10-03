import type { NextRequest } from "next/server";
import { getAuthUser } from "@/lib/server/auth";
import { notificationRecipient } from "@/lib/server/notification-recipient";
import { json, errorResponse } from "@/lib/server/respond";
import { markUserNotificationsRead } from "@/lib/gateway/clients/recommendation.client";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Sign in to manage notifications", 401);
  const who = notificationRecipient(user);
  if (!who) return json({ ok: true });
  const { id } = await params;
  try {
    return json(await markUserNotificationsRead(who, id, 3000));
  } catch {
    return errorResponse("Notifications are unavailable", 503);
  }
}
