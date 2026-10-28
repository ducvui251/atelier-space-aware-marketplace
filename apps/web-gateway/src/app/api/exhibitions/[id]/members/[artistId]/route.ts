import type { NextRequest } from "next/server";
import { removeExhibitionMember } from "@/lib/gateway/clients/exhibition.client";
import { exhibitionServiceError, requireExhibitionActor } from "@/lib/server/exhibition-access";
import { json } from "@/lib/server/respond";

/** The host or an admin removes a member or revokes an invitation; a member removes themselves. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string; artistId: string }> }) {
  const access = await requireExhibitionActor(request, false);
  if (!access.ok) return access.response;
  const { id, artistId } = await params;
  try {
    return json(await removeExhibitionMember(id, access.actor, artistId));
  } catch (error) {
    return exhibitionServiceError(error);
  }
}
