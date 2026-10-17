import type { NextRequest } from "next/server";
import { requireExhibitionActor, exhibitionServiceError } from "@/lib/server/exhibition-access";
import { requestService } from "@/lib/gateway/http-client";
import { json } from "@/lib/server/respond";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireExhibitionActor(request);
  if (!access.ok) return access.response;
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const query = new URLSearchParams({ requesterId: access.actor.id, requesterRole: access.actor.role });
  try {
    return json(await requestService("room-preview", `/v1/room-preview/exhibitions/${encodeURIComponent(id)}/contributions?${query}`, { method: "POST", body }));
  } catch (error) { return exhibitionServiceError(error); }
}
