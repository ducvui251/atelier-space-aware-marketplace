import type { NextRequest } from "next/server";
import { RespondInviteRequestSchema } from "@atelier/contracts";
import { respondToExhibitionInvite } from "@/lib/gateway/clients/exhibition.client";
import { exhibitionServiceError, requireExhibitionActor } from "@/lib/server/exhibition-access";
import { errorResponse, json } from "@/lib/server/respond";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // Not requiring verification here: an artist who lost it can still decline (joining is checked again by the service).
  const access = await requireExhibitionActor(request, false);
  if (!access.ok) return access.response;
  if (access.actor.role !== "artist") return errorResponse("Only an invited artist can answer an invitation", 403);
  const { id } = await params;
  const parsed = RespondInviteRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse("Say whether you accept the invitation", 400);
  try {
    return json(await respondToExhibitionInvite(id, access.actor, parsed.data.accept));
  } catch (error) {
    return exhibitionServiceError(error);
  }
}
