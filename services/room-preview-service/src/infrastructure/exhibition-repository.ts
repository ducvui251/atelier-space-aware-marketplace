import { artworkFitsExhibitionKind, getGroupExhibitionSlots, privateGroupRoomCapError, ExhibitionSceneDocumentSchema, gallerySlotTransform, getGalleryArtworkSlot, GALLERY_ARTWORK_SLOTS } from "@atelier/contracts";
import type { Artwork, Exhibition, ExhibitionCreatorType, ExhibitionPlacement, ExhibitionSceneDocument, SceneWall } from "@atelier/contracts";
import { query, transaction } from "@atelier/persistence";
import { requestInternalService } from "@atelier/config/service-client";

export interface Actor {
  id: string;
  role: ExhibitionCreatorType;
}

type ExhibitionRow = {
  id: string;
  exhibition_type: 'individual' | 'public' | 'private';
  content_kind: 'regular' | 'ai';
  fill_mode: 'manual' | 'open_call' | 'auto';
  theme_style: string | null;
  music_track_id: string | null;
  total_slots: number;
  first_published_at: string | null;
  title: string;
  slug: string;
  description: string | null;
  creator_type: string;
  creator_id: string;
  room_template_id: string;
  room_width: string | null;
  room_depth: string | null;
  wall_color: string | null;
  wall_segments: string | null;
  scene_document: string | null;
  status: string;
  featured: boolean;
  artwork_count: number;
  preview_artwork_id: string | null;
  created_at: string;
  updated_at: string;
};

type PlacementRow = {
  contributor_id: string | null;
  id: string;
  exhibition_id: string;
  artwork_id: string;
  position_x: string;
  position_y: string;
  position_z: string;
  rotation_x: string;
  rotation_y: string;
  rotation_z: string;
  scale: string;
  wall_id: string | null;
  frame_style: string | null;
  placement_order: number | null;
  created_at: string;
  updated_at: string;
};

// Every exhibition query aliases the table as `e` so these two correlated
// subqueries (read-model enrichment, not stored columns) resolve the same
// way in SELECT, INSERT ... RETURNING, and UPDATE ... RETURNING.
const EXHIBITION_COLUMNS = `e.exhibition_type, e.content_kind, e.fill_mode, e.theme_style, e.music_track_id::text, e.total_slots, e.first_published_at::text, e.id::text, e.title, e.slug, e.description, e.creator_type, e.creator_id::text, e.room_template_id, e.room_width::text, e.room_depth::text, e.wall_color, e.wall_segments::text, e.scene_document::text, e.status, e.featured, e.created_at::text, e.updated_at::text,
  (select count(*) from room_preview.exhibition_placements p where p.exhibition_id = e.id)::int as artwork_count,
  (select p.artwork_id::text from room_preview.exhibition_placements p where p.exhibition_id = e.id order by p.placement_order nulls last, p.created_at limit 1) as preview_artwork_id`;
const PLACEMENT_COLUMNS = `contributor_id::text, id::text, exhibition_id::text, artwork_id::text, position_x::text, position_y::text, position_z::text, rotation_x::text, rotation_y::text, rotation_z::text, scale::text, wall_id, frame_style, placement_order, created_at::text, updated_at::text`;

function parseWallSegments(raw: string | null): SceneWall[] | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown[];
    if (!Array.isArray(parsed)) return undefined;
    return parsed.map((seg) => {
      const s = seg as Record<string, unknown>;
      const start = s.start as unknown[];
      const end = s.end as unknown[];
      return {
        id: String(s.id ?? `w-${Math.random().toString(36).slice(2, 8)}`),
        start: [Number(start?.[0] ?? 0), Number(start?.[1] ?? 0)] as [number, number],
        end: [Number(end?.[0] ?? 0), Number(end?.[1] ?? 0)] as [number, number],
        height: Number(s.height ?? 3.2),
        thickness: Number(s.thickness ?? 0.15),
      };
    }).filter((w) => Number.isFinite(w.start[0]) && Number.isFinite(w.start[1]) && Number.isFinite(w.end[0]) && Number.isFinite(w.end[1]));
  } catch {
    return undefined;
  }
}

function mapExhibition(row: ExhibitionRow): Exhibition {
  return {
    id: row.id,
    type: row.exhibition_type ?? 'individual',
    contentKind: row.content_kind ?? 'regular',
    fillMode: row.fill_mode ?? 'manual',
    themeStyle: row.theme_style ?? undefined,
    ...(row.music_track_id ? { musicTrackId: row.music_track_id } : {}),
    totalSlots: row.total_slots ?? 0,
    usedSlots: row.artwork_count,
    firstPublishedAt: row.first_published_at ?? undefined,
    title: row.title,
    slug: row.slug,
    ...(row.description ? { description: row.description } : {}),
    creatorType: row.creator_type as ExhibitionCreatorType,
    creatorId: row.creator_id,
    roomTemplateId: row.room_template_id,
    ...(row.room_width !== null ? { roomWidth: Number(row.room_width) } : {}),
    ...(row.room_depth !== null ? { roomDepth: Number(row.room_depth) } : {}),
    ...(row.wall_color ? { wallColor: row.wall_color } : {}),
    ...(row.wall_segments ? { wallSegments: parseWallSegments(row.wall_segments) } : {}),
    ...(row.scene_document ? { scene: parseSceneDocument(row.scene_document) } : {}),
    status: row.status as Exhibition["status"],
    featured: row.featured,
    artworkCount: row.artwork_count,
    ...(row.preview_artwork_id ? { previewArtworkId: row.preview_artwork_id } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseSceneDocument(raw: string | null): ExhibitionSceneDocument | undefined {
  if (!raw) return undefined;
  try {
    const parsed = ExhibitionSceneDocumentSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return undefined;
    return {
      ...parsed.data,
      imagePlacements: parsed.data.imagePlacements?.map((image) => {
        const slot = getGalleryArtworkSlot(image.wallId);
        if (!slot) return image;
        const { scale, ...transform } = gallerySlotTransform(slot);
        return { ...image, ...transform, widthMeters: slot.width, heightMeters: slot.height };
      }),
    };
  } catch {
    return undefined;
  }
}

function mapPlacement(row: PlacementRow): ExhibitionPlacement {
  const slot = getGalleryArtworkSlot(row.wall_id);
  return {
    contributorId: row.contributor_id ?? undefined,
    id: row.id,
    exhibitionId: row.exhibition_id,
    artworkId: row.artwork_id,
    positionX: Number(row.position_x),
    positionY: Number(row.position_y),
    positionZ: Number(row.position_z),
    rotationX: Number(row.rotation_x),
    rotationY: Number(row.rotation_y),
    rotationZ: Number(row.rotation_z),
    scale: Number(row.scale),
    // Fixed slots follow corrected model measurements without rewriting saved artwork identities.
    ...(slot ? gallerySlotTransform(slot) : {}),
    ...(row.wall_id ? { wallId: row.wall_id } : {}),
    ...(row.frame_style ? { frameStyle: row.frame_style } : {}),
    ...(row.placement_order !== null ? { order: row.placement_order } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Ownership rule (3D Exhibition Implementation Plan §12): an admin may
 * manage any exhibition; an artist may only manage exhibitions they
 * themselves created.
 */
export function canManageExhibition(exhibition: Exhibition, actor: Actor): boolean {
  if (actor.role === "admin") return true;
  return exhibition.creatorType === "artist" && exhibition.creatorId === actor.id;
}

/** Private rooms this artist hosts that are not archived (a draft counts). `excludeId` leaves one room out, for re-opening it. */
export async function countOpenPrivateRooms(hostId: string, dependencies: { query: typeof query } = { query }, client?: Parameters<typeof query>[2], excludeId?: string): Promise<number> {
  const rows = await dependencies.query<{ count: number }>(
    `select count(*)::int as count from room_preview.exhibitions where exhibition_type = 'private' and status <> 'archived' and creator_id = $1::uuid${excludeId ? " and id::text <> $2" : ""}`,
    excludeId ? [hostId, excludeId] : [hostId], client);
  return rows[0]?.count ?? 0;
}

export async function listExhibitions(filter: { creatorId?: string; participantId?: string; memberId?: string; inviteeId?: string; status?: string; slug?: string }, dependencies: { query: typeof query } = { query }): Promise<Exhibition[]> {
  const conditions: string[] = [];
  const params: string[] = [];
  if (filter.creatorId) {
    params.push(filter.creatorId);
    conditions.push(`creator_id = $${params.length}::uuid`);
  }
  if (filter.participantId) {
    params.push(filter.participantId);
    conditions.push(`e.exhibition_type = 'public' and exists (select 1 from room_preview.exhibition_placements p where p.exhibition_id=e.id and p.contributor_id=$${params.length}::uuid)`);
  }
  if (filter.memberId) {
    params.push(filter.memberId);
    conditions.push(`e.exhibition_type = 'private' and exists (select 1 from room_preview.exhibition_members m where m.exhibition_id = e.id and m.artist_id = $${params.length}::uuid and m.status = 'accepted')`);
  }
  if (filter.inviteeId) {
    params.push(filter.inviteeId);
    conditions.push(`e.exhibition_type = 'private' and e.status <> 'archived' and exists (select 1 from room_preview.exhibition_members m where m.exhibition_id = e.id and m.artist_id = $${params.length}::uuid and m.status = 'invited')`);
  }
  if (filter.status) {
    params.push(filter.status);
    conditions.push(`status = $${params.length}`);
  }
  if (filter.slug) {
    params.push(filter.slug);
    conditions.push(`slug = $${params.length}`);
  }
  const where = conditions.length ? `where ${conditions.join(" and ")}` : "";
  const rows = await dependencies.query<ExhibitionRow>(
    `select ${EXHIBITION_COLUMNS} from room_preview.exhibitions e ${where} order by e.created_at desc`,
    params,
  );
  return rows.map(mapExhibition);
}

export async function findExhibitionById(id: string): Promise<Exhibition | null> {
  const rows = await query<ExhibitionRow>(
    `select ${EXHIBITION_COLUMNS} from room_preview.exhibitions e where e.id::text = $1`,
    [id],
  );
  return rows[0] ? mapExhibition(rows[0]) : null;
}

export class RoomLimitError extends Error {}

/** Returns null when the slug is already taken; throws RoomLimitError when the host has too many open private rooms. */
export async function createExhibition(input: {
  type?: 'individual' | 'public' | 'private';
  contentKind?: 'regular' | 'ai';
  fillMode?: 'manual' | 'open_call' | 'auto';
  themeStyle?: string;
  totalSlots?: number;
  creatorType: ExhibitionCreatorType;
  creatorId: string;
  title: string;
  slug: string;
  description?: string;
  roomTemplateId: string;
  roomWidth?: number;
  roomDepth?: number;
  wallColor?: string;
  wallSegments?: SceneWall[];
  scene?: ExhibitionSceneDocument;
  featured?: boolean;
}, existingClient?: Parameters<typeof query>[2]): Promise<Exhibition | null> {
  const insert = async (client?: Parameters<typeof query>[2]) => {
  const existing = await query<{ id: string }>(`select id::text from room_preview.exhibitions where slug = $1`, [input.slug], client);
  if (existing[0]) return null;
  if (input.type === "private") {
    // One host creating several rooms at once is serialised here so the cap of open rooms cannot be exceeded.
    await query(`select pg_advisory_xact_lock(hashtext($1))`, [`private-rooms:${input.creatorId}`], client);
    const problem = privateGroupRoomCapError(await countOpenPrivateRooms(input.creatorId, { query }, client));
    if (problem) throw new RoomLimitError(problem);
  }

  const rows = await query<ExhibitionRow>(
    `insert into room_preview.exhibitions as e (title, slug, description, creator_type, creator_id, room_template_id, room_width, room_depth, wall_color, wall_segments, scene_document, featured, exhibition_type, theme_style, total_slots, content_kind, fill_mode)
     values ($1, $2, $3, $4, $5::uuid, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
     returning ${EXHIBITION_COLUMNS}`,
    [
      input.title,
      input.slug,
      input.description ?? null,
      input.creatorType,
      input.creatorId,
      input.roomTemplateId,
      input.roomWidth ?? null,
      input.roomDepth ?? null,
      input.wallColor ?? null,
      input.wallSegments ? JSON.stringify(input.wallSegments) : null,
      input.scene ? JSON.stringify(input.scene) : null,
      input.featured ?? false,
      input.type ?? 'individual',
      input.themeStyle ?? null,
      input.totalSlots ?? 0,
      input.contentKind ?? 'regular',
      input.fillMode ?? 'manual',
    ],
    client,
  );
  return mapExhibition(rows[0]);
  };
  // `existingClient` lets a caller that already holds a transaction (the AI-exhibition sync) create the room inside it.
  return input.type === "private" ? transaction(insert, existingClient) : insert(existingClient);
}

/** Returns null when the slug is already taken by a different exhibition. */
export async function updateExhibition(
  id: string,
  patch: {
    themeStyle?: string;
    title?: string;
    slug?: string;
    description?: string;
    roomTemplateId?: string;
    roomWidth?: number;
    roomDepth?: number;
    wallColor?: string;
    wallSegments?: SceneWall[];
    scene?: ExhibitionSceneDocument;
    status?: Exhibition["status"];
    featured?: boolean;
    musicTrackId?: string | null;
  },
  client?: Parameters<typeof query>[2],
): Promise<Exhibition | null> {
  if (patch.slug) {
    const existing = await query<{ id: string }>(`select id::text from room_preview.exhibitions where slug = $1 and id::text != $2`, [patch.slug, id], client);
    if (existing[0]) return null;
  }

  const setClauses: string[] = [];
  const params: unknown[] = [];
  const addSet = (column: string, value: unknown) => {
    params.push(value);
    setClauses.push(`${column} = $${params.length}`);
  };
  if (patch.themeStyle !== undefined) addSet("theme_style", patch.themeStyle);
  if (patch.title !== undefined) addSet("title", patch.title);
  if (patch.slug !== undefined) addSet("slug", patch.slug);
  if (patch.description !== undefined) addSet("description", patch.description);
  if (patch.roomTemplateId !== undefined) addSet("room_template_id", patch.roomTemplateId);
  if (patch.roomTemplateId !== undefined || patch.scene !== undefined) {
    const existing = await findExhibitionById(id);
    params.push(getGroupExhibitionSlots(patch.roomTemplateId ?? existing!.roomTemplateId, patch.scene ?? existing!.scene).length);
    setClauses.push(`total_slots = case when exhibition_type in ('public', 'private') then $${params.length} else total_slots end`);
  }
  if (patch.roomWidth !== undefined) addSet("room_width", patch.roomWidth);
  if (patch.roomDepth !== undefined) addSet("room_depth", patch.roomDepth);
  if (patch.wallColor !== undefined) addSet("wall_color", patch.wallColor);
  if (patch.wallSegments !== undefined) addSet("wall_segments", JSON.stringify(patch.wallSegments));
  if (patch.scene !== undefined) addSet("scene_document", JSON.stringify(patch.scene));
  if (patch.status !== undefined) addSet("status", patch.status);
  if (patch.featured !== undefined) addSet("featured", patch.featured);
  if (patch.musicTrackId !== undefined) addSet("music_track_id", patch.musicTrackId);
  if (setClauses.length === 0) return findExhibitionById(id);

  params.push(id);
  const rows = await query<ExhibitionRow>(
    `update room_preview.exhibitions as e set ${setClauses.join(", ")} where e.id::text = $${params.length}
     returning ${EXHIBITION_COLUMNS}`,
    params,
    client,
  );
  const updated = rows[0];
  if (!updated) return null;

  // A resize leaves the classic four-wall placements exactly where they were
  // in absolute X/Z — which used to sit flush against the old wall but now
  // floats short of (or past) the new one, rendering as invisible/clipped in
  // Add Content's 3D preview. Snap each front/back/left/right placement back
  // onto its wall using the *new* dimensions; the along-wall axis (X for
  // front/back, Z for left/right) is left untouched. WALL_INSET (0.1) must
  // match apps/web-gateway/.../AddContentStep.tsx's own constant.
  if ((patch.roomWidth !== undefined || patch.roomDepth !== undefined) && updated.room_width && updated.room_depth) {
    const WALL_INSET = 0.1;
    const halfWidth = Number(updated.room_width) / 2 - WALL_INSET;
    const halfDepth = Number(updated.room_depth) / 2 - WALL_INSET;
    await query(
      `update room_preview.exhibition_placements
       set position_z = case wall_id when 'front' then $1 when 'back' then $2 else position_z end,
           position_x = case wall_id when 'left' then $3 when 'right' then $4 else position_x end,
           updated_at = now()
       where exhibition_id::text = $5 and wall_id in ('front', 'back', 'left', 'right')`,
      [-halfDepth, halfDepth, -halfWidth, halfWidth, id],
      client,
    );
  }

  return mapExhibition(updated);
}

export async function deleteExhibition(id: string): Promise<boolean> {
  const rows = await query<{ id: string }>(`delete from room_preview.exhibitions where id::text = $1 returning id::text`, [id]);
  return Boolean(rows[0]);
}

export async function listExhibitionPlacements(exhibitionId: string): Promise<ExhibitionPlacement[]> {
  const rows = await query<PlacementRow>(
    `select ${PLACEMENT_COLUMNS} from room_preview.exhibition_placements where exhibition_id::text = $1 order by placement_order nulls last, created_at`,
    [exhibitionId],
  );
  return rows.map(mapPlacement);
}

/**
 * An artist may only place their own artworks (§12); admins may place any
 * artist's. Ownership is verified over HTTP against artist-artwork-service,
 * never by joining across schemas.
 *
 * Every placement, regardless of who makes it, additionally requires the
 * artwork itself to be `verified` — a pending or rejected piece has not
 * cleared the marketplace's authenticity review and must not appear in a
 * public 3D exhibition. This applies to admins too: verification review is
 * a separate gate from ownership, not something the admin role bypasses.
 */
export async function canUseArtwork(artworkId: string, actor: Actor, correlationId: string, contentKind: "regular" | "ai" = "regular"): Promise<boolean> {
  const artwork = await requestInternalService<Pick<Artwork, "artistId" | "verificationStatus" | "creationMethod" | "aiMetadataHit" | "aiDetectionStatus">>(
    "artist-artwork",
    `/v1/artist-artwork/artworks/${encodeURIComponent(artworkId)}`,
    { correlationId },
  ).catch(() => null);
  if (!artwork || artwork.verificationStatus !== "verified") return false;
  // AI works hang only in AI exhibitions and every other work only in the rest (a work held for a prompt mismatch hangs nowhere).
  if (!artworkFitsExhibitionKind(artwork, contentKind)) return false;
  return actor.role === "admin" || artwork.artistId === actor.id;
}

export async function createExhibitionPlacement(
  exhibitionId: string,
  input: {
    artworkId: string;
    positionX?: number;
    positionY?: number;
    positionZ?: number;
    rotationX?: number;
    rotationY?: number;
    rotationZ?: number;
    scale?: number;
    wallId?: string;
    frameStyle?: string;
    order?: number;
  },
): Promise<ExhibitionPlacement> {
  const rows = await query<PlacementRow>(
    `insert into room_preview.exhibition_placements
       (exhibition_id, artwork_id, position_x, position_y, position_z, rotation_x, rotation_y, rotation_z, scale, wall_id, frame_style, placement_order)
     values ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     returning ${PLACEMENT_COLUMNS}`,
    [
      exhibitionId,
      input.artworkId,
      input.positionX ?? 0,
      input.positionY ?? 0,
      input.positionZ ?? 0,
      input.rotationX ?? 0,
      input.rotationY ?? 0,
      input.rotationZ ?? 0,
      input.scale ?? 1,
      input.wallId ?? null,
      input.frameStyle ?? null,
      input.order ?? null,
    ],
  );
  return mapPlacement(rows[0]);
}

export async function findExhibitionPlacement(exhibitionId: string, placementId: string): Promise<ExhibitionPlacement | null> {
  const rows = await query<PlacementRow>(
    `select ${PLACEMENT_COLUMNS} from room_preview.exhibition_placements where exhibition_id::text = $1 and id::text = $2`,
    [exhibitionId, placementId],
  );
  return rows[0] ? mapPlacement(rows[0]) : null;
}

export async function updateExhibitionPlacement(
  exhibitionId: string,
  placementId: string,
  patch: {
    positionX?: number;
    positionY?: number;
    positionZ?: number;
    rotationX?: number;
    rotationY?: number;
    rotationZ?: number;
    scale?: number;
    wallId?: string;
    frameStyle?: string;
    order?: number;
  },
): Promise<ExhibitionPlacement | null> {
  const setClauses: string[] = [];
  const params: unknown[] = [];
  const addSet = (column: string, value: unknown) => {
    params.push(value);
    setClauses.push(`${column} = $${params.length}`);
  };
  if (patch.positionX !== undefined) addSet("position_x", patch.positionX);
  if (patch.positionY !== undefined) addSet("position_y", patch.positionY);
  if (patch.positionZ !== undefined) addSet("position_z", patch.positionZ);
  if (patch.rotationX !== undefined) addSet("rotation_x", patch.rotationX);
  if (patch.rotationY !== undefined) addSet("rotation_y", patch.rotationY);
  if (patch.rotationZ !== undefined) addSet("rotation_z", patch.rotationZ);
  if (patch.scale !== undefined) addSet("scale", patch.scale);
  if (patch.wallId !== undefined) addSet("wall_id", patch.wallId);
  if (patch.frameStyle !== undefined) addSet("frame_style", patch.frameStyle);
  if (patch.order !== undefined) addSet("placement_order", patch.order);
  if (setClauses.length === 0) return findExhibitionPlacement(exhibitionId, placementId);

  params.push(exhibitionId, placementId);
  const rows = await query<PlacementRow>(
    `update room_preview.exhibition_placements set ${setClauses.join(", ")}
     where exhibition_id::text = $${params.length - 1} and id::text = $${params.length}
     returning ${PLACEMENT_COLUMNS}`,
    params,
  );
  return rows[0] ? mapPlacement(rows[0]) : null;
}

export async function deleteExhibitionPlacement(exhibitionId: string, placementId: string): Promise<boolean> {
  const rows = await query<{ id: string }>(
    `delete from room_preview.exhibition_placements where exhibition_id::text = $1 and id::text = $2 returning id::text`,
    [exhibitionId, placementId],
  );
  return Boolean(rows[0]);
}
