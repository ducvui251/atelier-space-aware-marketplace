import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { isGroupExhibition } from "@atelier/contracts";
import { canViewForViewer } from "@/lib/exhibition-visibility";
import { exhibitionLookups, getExhibitionViewer } from "@/lib/server/exhibition-access";
import { findExhibitionById, listExhibitionPlacements } from "@/lib/gateway/clients/exhibition.client";
import { findArtwork } from "@/lib/gateway/clients/artwork.client";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization" };
  try {
    const { id } = await params;
    const exhibition = await findExhibitionById(id);
    if (!exhibition || !isGroupExhibition(exhibition.type) || !(await canViewForViewer(exhibition, await getExhibitionViewer(request), exhibitionLookups))) {
      return Response.json({ error: "Exhibition unavailable" }, { status: 404, headers });
    }
    const placements = await listExhibitionPlacements(id);
    const etag = '"' + createHash("sha256").update(JSON.stringify([exhibition.status, placements])).digest("hex") + '"';
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ...headers, ETag: etag } });
    const items = await Promise.all(placements.map(async placement => ({ placement, artwork: await findArtwork(placement.artworkId) })));
    return Response.json({ status: exhibition.status, placements, placedArtworks: items.filter(item => item.artwork?.verificationStatus === "verified") }, { headers: { ...headers, ETag: etag } });
  } catch {
    return Response.json({ error: "Could not synchronize gallery" }, { status: 503, headers });
  }
}
