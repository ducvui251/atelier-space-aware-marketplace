import { artworkFitsExhibitionKind, isGroupExhibition, resolveContributionWallPlacement, groupSlotWallId, GALLERY_ARTWORK_SLOTS, type ContributionWallPlacement, gallerySlotTransform, getGroupExhibitionSlots, type ExhibitionSceneDocument, type Artwork, type Artist } from "@atelier/contracts";
import { query, transaction } from "@atelier/persistence";
import { requestInternalService } from "@atelier/config/service-client";
import type { Actor } from "./exhibition-repository.ts";

export class ContributionError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export const normalizeStyle = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
export type RemovalReason = "UNSUITABLE_POSITION" | "UNSUITABLE_ARTWORK";
export type Contribution = { action: "place"; slotId: string; artworkId: string; placementId?: string; wallPlacement?: ContributionWallPlacement }
  | { action: "withdraw"; placementId: string }
  | { action: "remove"; placementId: string; reasonCode: RemovalReason; note?: string };

export async function mutateContribution(id: string, actor: Actor, input: Contribution, correlationId: string, dependencies = { query, transaction, requestInternalService }) {
  const { query: execute, transaction: atomic, requestInternalService: request } = dependencies;
  return atomic(async client => {
    const [exhibition] = await execute<{ title: string; exhibition_type: "individual" | "public" | "private"; content_kind?: "regular" | "ai"; creator_type: "artist" | "admin"; creator_id: string; room_template_id: string; theme_style: string; status: string; total_slots: number; scene_document?: ExhibitionSceneDocument | string | null }>(
      `select * from room_preview.exhibitions where id::text = $1 for update`, [id], client);
    if (!exhibition) throw new ContributionError(404, "Exhibition not found");
    if (!isGroupExhibition(exhibition.exhibition_type)) throw new ContributionError(400, "Group exhibition required");
    const isPrivate = exhibition.exhibition_type === "private";
    const artistHostId = exhibition.creator_type === "artist" ? exhibition.creator_id : undefined;
    const event = async (type: string, payload: unknown) => {
      await execute(`insert into room_preview.event_outbox(event_type, aggregate_id, correlation_id, payload) values ($1,$2::uuid,$3::uuid,$4::jsonb)`,
        [type, id, correlationId, JSON.stringify(payload)], client);
    };
    const current = "placementId" in input && input.placementId ? (await execute<{ id: string; artwork_id: string; contributor_id: string; wall_id: string }>(
      `select * from room_preview.exhibition_placements where exhibition_id::text=$1 and id::text=$2`, [id, input.placementId], client))[0] : undefined;
    if ("placementId" in input && input.placementId && !current) throw new ContributionError(404, "Placement not found");
    if (input.action === "remove") {
      if (actor.role !== "admin" && actor.id !== artistHostId) throw new ContributionError(403, "Only the host or an admin can remove artworks");
      if (!current?.contributor_id) throw new ContributionError(400, "Contribution required");
      const artwork = await request<Artwork>("artist-artwork", `/v1/artist-artwork/artworks/${current.artwork_id}`, { correlationId });
      await execute(`insert into room_preview.exhibition_removals(exhibition_id,slot_id,artwork_id,artist_id,admin_id,reason_code,note) values($1::uuid,$2,$3::uuid,$4::uuid,$5::uuid,$6,$7)`,
        [id,current.wall_id,current.artwork_id,current.contributor_id,actor.id,input.reasonCode,input.note ?? null],client);
      await event("ExhibitionArtworkRemoved", { exhibitionId: id, exhibitionTitle: exhibition.title, artworkId: current.artwork_id, artworkTitle: artwork.title, artistId: current.contributor_id, slotId: current.wall_id, reasonCode: input.reasonCode, note: input.note,
        guidance: input.reasonCode === "UNSUITABLE_POSITION" ? "Bạn có thể đặt tranh này vào vị trí khác hoặc chọn tranh khác." : "Bạn phải chọn tranh khác để tham gia exhibition này." });
    } else {
      if (exhibition.status !== "artists") throw new ContributionError(409, "Artist contributions are closed");
      if (actor.role !== "artist" || (current && current.contributor_id !== actor.id)) throw new ContributionError(403, "Only your own contributions can be changed");
      // A private room is only for its host and the artists who accepted the invitation.
      if (isPrivate && actor.id !== exhibition.creator_id) {
        const member = await execute(`select 1 from room_preview.exhibition_members where exhibition_id::text = $1 and artist_id::text = $2 and status = 'accepted'`, [id, actor.id], client);
        if (!member.length) throw new ContributionError(403, "Only members of this group can add artworks");
      }
    }
    if (input.action !== "place") {
      await execute(`delete from room_preview.exhibition_placements where id::text=$1`, [current!.id],client);
      return { removed: true };
    }
    if (exhibition.status !== "artists") throw new ContributionError(409, "Exhibition is not accepting contributions");
    const scene = typeof exhibition.scene_document === "string" ? JSON.parse(exhibition.scene_document) : exhibition.scene_document;
    const slot = getGroupExhibitionSlots(exhibition.room_template_id, scene).find(slot => slot.id === input.slotId);
    if (!slot && !input.wallPlacement) throw new ContributionError(400, "Invalid slot");
    const artist = await request<Artist>("artist-artwork", `/v1/artist-artwork/artists/${actor.id}`, { correlationId });
    const artwork = await request<Artwork>("artist-artwork", `/v1/artist-artwork/artworks/${input.artworkId}`, { correlationId });
    if (artist.verificationStatus !== "verified" || artwork.artistId !== actor.id || artwork.verificationStatus !== "verified") throw new ContributionError(403, "Verified artist and own verified artwork required");
    // AI works hang only in AI exhibitions and never in the rest; an AI exhibition's theme is "AI-generated", not an art style.
    const contentKind = exhibition.content_kind ?? "regular";
    if (!artworkFitsExhibitionKind(artwork, contentKind)) throw new ContributionError(400, contentKind === "ai" ? "Only AI-generated artworks can hang in an AI exhibition" : "AI-generated artworks can only hang in AI exhibitions");
    if (contentKind !== "ai" && exhibition.theme_style?.trim() && !artwork.style.some(style => normalizeStyle(style) === normalizeStyle(exhibition.theme_style))) throw new ContributionError(400, "Artwork does not match exhibition style");
    let free: ReturnType<typeof resolveContributionWallPlacement> | undefined;
    if (input.wallPlacement) {
      if (GALLERY_ARTWORK_SLOTS[exhibition.room_template_id] || !scene) throw new ContributionError(400, "Choose an existing frame in this gallery");
      try { free = resolveContributionWallPlacement(scene, input.wallPlacement, artwork); }
      catch (error) { throw new ContributionError(400, error instanceof Error ? error.message : "Invalid position"); }
      input.slotId = free.id;
      const others = await execute<{ id: string; wall_id: string; artwork_id: string; position_x: number; position_y: number; position_z: number; rotation_y: number; scale: number }>(`select * from room_preview.exhibition_placements where exhibition_id::text=$1`, [id], client);
      for (const other of others) {
        if (other.id === current?.id || groupSlotWallId(other.wall_id) !== input.wallPlacement.wallId) continue;
        if (Math.cos((Number(other.rotation_y) - free.rotationY) * Math.PI / 180) < .5) continue;
        const otherArtwork = await request<Artwork>("artist-artwork", `/v1/artist-artwork/artworks/${other.artwork_id}`, { correlationId });
        const distance = Math.hypot(Number(other.position_x) - free.positionX, Number(other.position_z) - free.positionZ);
        if (distance < (free.width + otherArtwork.widthCm / 100 * Number(other.scale)) / 2 + .1 && Math.abs(Number(other.position_y) - free.positionY) < (free.height + otherArtwork.heightCm / 100 * Number(other.scale)) / 2 + .1) throw new ContributionError(409, "Another artwork occupies this wall position");
      }
    }
    const blocks = await execute(`select id from room_preview.exhibition_removals where exhibition_id::text=$1 and artwork_id::text=$2 and (reason_code='UNSUITABLE_ARTWORK' or slot_id=$3) limit 1`,[id,input.artworkId,input.slotId],client);
    if (blocks.length) throw new ContributionError(403, "Artwork is blocked for this exhibition or slot");
    const conflicts = await execute(`select id from room_preview.exhibition_placements where exhibition_id::text=$1 and (wall_id=$2 or artwork_id::text=$3) and ($4::text is null or id::text<>$4)`,[id,input.slotId,input.artworkId,current?.id ?? null],client);
    if (conflicts.length) throw new ContributionError(409, "Slot occupied or artwork already placed; refresh slots");
    const [before] = await execute<{ count: number }>(`select count(*)::int as count from room_preview.exhibition_placements where exhibition_id::text=$1`,[id],client);
    if (current) await execute(`delete from room_preview.exhibition_placements where id::text=$1`,[current.id],client);
    const t = free ?? gallerySlotTransform(slot!);
    if (!free && slot!.wallId) t.scale = Math.min(1, slot!.width * 100 / artwork.widthCm, slot!.height * 100 / artwork.heightCm);
    const [placement] = await execute(`insert into room_preview.exhibition_placements(exhibition_id,artwork_id,contributor_id,wall_id,position_x,position_y,position_z,rotation_x,rotation_y,rotation_z,scale) values($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8,$9,$10,$11) returning id::text`,
      [id,input.artworkId,actor.id,input.slotId,t.positionX,t.positionY,t.positionZ,t.rotationX,t.rotationY,t.rotationZ,t.scale],client);
    if (!current && before.count + 1 === exhibition.total_slots) await event("ExhibitionFilled", { exhibitionId: id, title: exhibition.title, ...(artistHostId ? { hostId: artistHostId } : {}) });
    return placement;
  });
}
