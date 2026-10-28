import type { NextRequest } from "next/server";
import { InviteMemberRequestSchema } from "@atelier/contracts";
import { listArtists } from "@/lib/gateway/clients/artwork.client";
import { inviteExhibitionMember, listExhibitionMembers } from "@/lib/gateway/clients/exhibition.client";
import { exhibitionServiceError, requireExhibitionActor } from "@/lib/server/exhibition-access";
import { errorResponse, json } from "@/lib/server/respond";

/** The group's members with their names, for the host, an admin or an accepted member. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireExhibitionActor(request);
  if (!access.ok) return access.response;
  const { id } = await params;
  try {
    const [members, artists] = await Promise.all([listExhibitionMembers(id, access.actor), listArtists().catch(() => [])]);
    const names = new Map(artists.map(artist => [artist.id, artist.displayName]));
    const items = members.map(member => ({ ...member, displayName: names.get(member.artistId) }));
    return json({ items, total: items.length });
  } catch (error) {
    return exhibitionServiceError(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireExhibitionActor(request);
  if (!access.ok) return access.response;
  const { id } = await params;
  const parsed = InviteMemberRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse("Choose an artist to invite", 400);
  try {
    return json(await inviteExhibitionMember(id, access.actor, parsed.data.artistId));
  } catch (error) {
    return exhibitionServiceError(error);
  }
}
