import { AI_EXHIBITION_THEME, AI_GALLERY_SYSTEM_ID, GALLERY_ARTWORK_SLOTS, gallerySlotTransform, getGroupExhibitionSlots, type Artwork, type Exhibition, type GroupExhibitionSlot } from "@atelier/contracts";
import { query, transaction, type PoolClient } from "@atelier/persistence";
import { requestInternalService } from "@atelier/config/service-client";
import { assignToSlots, planAiExhibitions, slotScale, type AiWork, type PlannedExhibition } from "../application/ai-room.ts";
import { createExhibition, updateExhibition } from "./exhibition-repository.ts";

export interface AiGallerySettings { autoCreate: boolean; templateId: string | null }

export async function getAiGallerySettings(client?: PoolClient): Promise<AiGallerySettings> {
  const rows = await query<{ auto_create: boolean; template_id: string | null }>(`select auto_create, template_id from room_preview.ai_gallery_settings where id = 1`, [], client);
  return { autoCreate: rows[0]?.auto_create ?? true, templateId: rows[0]?.template_id ?? null };
}

export async function saveAiGallerySettings(input: { autoCreate?: boolean; templateId?: string | null }): Promise<AiGallerySettings> {
  const current = await getAiGallerySettings();
  const next = { autoCreate: input.autoCreate ?? current.autoCreate, templateId: input.templateId === undefined ? current.templateId : input.templateId };
  await query(
    `insert into room_preview.ai_gallery_settings (id, auto_create, template_id) values (1, $1, $2)
     on conflict (id) do update set auto_create = excluded.auto_create, template_id = excluded.template_id, updated_at = now()`,
    [next.autoCreate, next.templateId],
  );
  return next;
}

/** The premade room with the most artwork slots: fewer, fuller AI galleries than many sparse ones. */
export function defaultAiTemplateId(): string {
  return Object.entries(GALLERY_ARTWORK_SLOTS).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))[0]![0];
}

const toWork = (artwork: Artwork): AiWork => ({ id: artwork.id, artistId: artwork.artistId, widthCm: artwork.widthCm, heightCm: artwork.heightCm });

async function fetchAiLabelled(search: string, correlationId: string): Promise<Artwork[]> {
  return (await requestInternalService<{ items: Artwork[] }>("artist-artwork", `/v1/artist-artwork/artworks/ai-labelled?${search}`, { correlationId })).items;
}

type PlacementRow = { id: string; exhibition_id: string; artwork_id: string; wall_id: string | null };
type ExhibitionRow = { id: string; content_kind: "regular" | "ai"; fill_mode: "manual" | "open_call" | "auto"; status: string; room_template_id: string; scene_document: string | null };

async function insertPlacement(client: PoolClient, exhibitionId: string, slot: GroupExhibitionSlot, work: AiWork): Promise<void> {
  const transform = gallerySlotTransform(slot);
  const scale = slotScale(slot, work);
  await query(
    `insert into room_preview.exhibition_placements (exhibition_id, artwork_id, contributor_id, wall_id, position_x, position_y, position_z, rotation_x, rotation_y, rotation_z, scale)
     values ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [exhibitionId, work.id, work.artistId, slot.id, transform.positionX, transform.positionY, transform.positionZ, transform.rotationX, transform.rotationY, transform.rotationZ, scale ?? transform.scale],
    client,
  );
}

export interface AiSyncResult { removed: number; placed: number; created: number; leftover: number }

/**
 * Brings the AI exhibitions in step with the current AI labels, all in one transaction under an advisory lock so two
 * triggers (an event and the periodic reconcile) cannot hang the same work twice:
 *  1. read every AI-labelled work from artist-artwork-service (the labels' only owner); if that read fails nothing
 *     changes, so an outage can never empty the galleries;
 *  2. plan with the pure `planAiExhibitions`, delete the removals and insert the additions;
 *  3. when auto-create is on and enough works are left, open a new published "AI Gallery #n" and hang them.
 * `createNow` is the admin's button: it also opens a room for a partial batch.
 */
export async function syncAiExhibitions(options: { createNow?: boolean; correlationId?: string } = {}): Promise<AiSyncResult> {
  const correlationId = options.correlationId ?? crypto.randomUUID();
  const [allAi, hangable, autoHangable] = await Promise.all([
    fetchAiLabelled("scope=all", correlationId),
    fetchAiLabelled("scope=hangable", correlationId),
    fetchAiLabelled("scope=hangable&autoGallery=1", correlationId),
  ]);
  const allAiIds = new Set(allAi.map((artwork) => artwork.id));

  return transaction(async (client) => {
    await query(`select pg_advisory_xact_lock(hashtext('ai-exhibition-sync'))`, [], client);
    const settings = await getAiGallerySettings(client);

    const exhibitionRows = await query<ExhibitionRow>(
      `select id::text, content_kind, fill_mode, status, room_template_id, scene_document::text from room_preview.exhibitions
        where content_kind = 'ai' or id in (select exhibition_id from room_preview.exhibition_placements where artwork_id = any($1::uuid[]))
        order by created_at asc, id asc`,
      [[...allAiIds]],
      client,
    );
    const placementRows = exhibitionRows.length === 0 ? [] : await query<PlacementRow>(
      `select id::text, exhibition_id::text, artwork_id::text, wall_id from room_preview.exhibition_placements where exhibition_id = any($1::uuid[])`,
      [exhibitionRows.map((row) => row.id)],
      client,
    );
    const exhibitions: PlannedExhibition[] = exhibitionRows.map((row) => ({
      id: row.id,
      contentKind: row.content_kind,
      fillMode: row.fill_mode,
      status: row.status,
      slots: row.content_kind === "ai" ? getGroupExhibitionSlots(row.room_template_id, row.scene_document ? JSON.parse(row.scene_document) : undefined) : [],
      placements: placementRows.filter((placement) => placement.exhibition_id === row.id).map((placement) => ({ id: placement.id, artworkId: placement.artwork_id, slotId: placement.wall_id })),
    }));

    const plan = planAiExhibitions({ allAiIds, hangable: new Map(hangable.map((artwork) => [artwork.id, toWork(artwork)])), autoHangable: autoHangable.map(toWork), exhibitions });
    if (plan.removals.length) await query(`delete from room_preview.exhibition_placements where id = any($1::uuid[])`, [plan.removals.map((removal) => removal.placementId)], client);
    for (const { exhibitionId, slot, work } of plan.additions) await insertPlacement(client, exhibitionId, slot, work);

    let leftover = plan.leftover;
    let created = 0;
    let placed = plan.additions.length;
    if (settings.autoCreate && leftover.length > 0) {
      const templateId = settings.templateId && GALLERY_ARTWORK_SLOTS[settings.templateId] ? settings.templateId : defaultAiTemplateId();
      const slots = getGroupExhibitionSlots(templateId);
      const threshold = options.createNow ? 1 : slots.length;
      const existing = await query<{ n: string }>(`select count(*)::text as n from room_preview.exhibitions where content_kind = 'ai' and fill_mode = 'auto'`, [], client);
      let next = Number(existing[0]?.n ?? 0) + 1;
      // Each pass opens one room and fills it; a partial batch (the admin's "create now") ends the loop because it empties `leftover`.
      while (leftover.length >= threshold && created < 20) {
        let room: Exhibition | null = null;
        for (let attempts = 0; !room && attempts < 50; attempts++, next++) {
          room = await createExhibition({ type: "public", contentKind: "ai", fillMode: "auto", themeStyle: AI_EXHIBITION_THEME, totalSlots: slots.length, creatorType: "admin", creatorId: AI_GALLERY_SYSTEM_ID, title: `AI Gallery #${next}`, slug: `ai-gallery-${next}`, description: "Artworks made with AI, hung automatically. They are for viewing only.", roomTemplateId: templateId }, client);
        }
        if (!room) break;
        await updateExhibition(room.id, { status: "published" }, client);
        const batch = assignToSlots(slots, leftover);
        for (const { slot, work } of batch) await insertPlacement(client, room.id, slot, work);
        leftover = leftover.slice(batch.length);
        placed += batch.length;
        created += 1;
      }
    }
    return { removed: plan.removals.length, placed, created, leftover: leftover.length };
  });
}
