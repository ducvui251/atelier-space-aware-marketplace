import type { NextRequest } from "next/server";
import { listArtists } from "@/lib/gateway/clients/artwork.client";
import { listInvitedExhibitions } from "@/lib/gateway/clients/exhibition.client";
import { exhibitionServiceError, requireExhibitionActor } from "@/lib/server/exhibition-access";
import { json } from "@/lib/server/respond";

/** Private group exhibitions the signed-in artist has been invited to and has not answered yet. */
export async function GET(request: NextRequest) {
  const access = await requireExhibitionActor(request);
  if (!access.ok) return access.response;
  if (access.actor.role !== "artist") return json({ items: [], total: 0 });
  try {
    const [rooms, artists] = await Promise.all([listInvitedExhibitions(access.actor.id), listArtists().catch(() => [])]);
    const names = new Map(artists.map(artist => [artist.id, artist.displayName]));
    const items = rooms.map(({ id, title, description }) => ({ exhibition: { id, title, description }, hostName: names.get(rooms.find(room => room.id === id)!.creatorId) ?? "An Atelier artist" }));
    return json({ items, total: items.length });
  } catch (error) {
    return exhibitionServiceError(error);
  }
}
