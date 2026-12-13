import { AI_EXHIBITION_THEME, AiGallerySettingsRequestSchema, AiGallerySyncRequestSchema, aiExhibitionCreateError, exhibitionTransitionError, getGroupExhibitionSlots, isGroupExhibition, ExhibitionContributionRequestSchema, gallerySlotPlacementError, GALLERY_ARTWORK_SLOTS } from "@atelier/contracts";
import { createServiceServer, getPort, readJson, writeServiceError, writeServiceJson, type ServiceRouteHandler } from "@atelier/config/http";
import {
  CreateBuyerRoomRequestSchema, RenameBuyerRoomRequestSchema,
  CreateExhibitionPlacementRequestSchema,
  CreateExhibitionRequestSchema,
  CreatePlacementRequestSchema,
  ExploreQuerySchema,
  UpdateExhibitionPlacementRequestSchema,
  UpdateExhibitionRequestSchema,
  getViewerSpawnError,
  getSceneStairPlacementError,
  parseBody,
} from "@atelier/contracts";
import { ping } from "@atelier/persistence";
import { consumeEvents, runOutboxPublisher } from "@atelier/events";
import { defaultAiTemplateId, getAiGallerySettings, saveAiGallerySettings, syncAiExhibitions } from "./infrastructure/ai-room-repository.ts";
import { ContributionError, mutateContribution } from "./infrastructure/public-exhibition.ts";
import { createMemberRoutes, requireActorFromQuery } from "./infrastructure/member-routes.ts";
import { openPrivateRoom } from "./infrastructure/private-room-open.ts";
import { streamExhibitionChanges } from "./infrastructure/exhibition-live.ts";
import { health } from "./health.ts";
import { rooms } from "./infrastructure/rooms.ts";
import { createBuyerRoom, renameBuyerRoom, createPlacement, deletePlacement, listBuyerRooms, listPlacements } from "./infrastructure/room-repository.ts";
import { buildExploreStatus } from "./application/explore.ts";
import { findFeaturedArtworkIds, findPublishedExhibitionsFor } from "./infrastructure/explore-repository.ts";
import {
  RoomLimitError,
  canManageExhibition,
  canUseArtwork,
  createExhibition,
  createExhibitionPlacement,
  deleteExhibition,
  deleteExhibitionPlacement,
  findExhibitionById,
  listExhibitionPlacements,
  listExhibitions,
  updateExhibition,
  updateExhibitionPlacement,
} from "./infrastructure/exhibition-repository.ts";

const routes: Record<string, ServiceRouteHandler> = {
  ...createMemberRoutes(),
  "GET /v1/room-preview/exhibitions/:id/events": streamExhibitionChanges,
  "POST /v1/room-preview/exhibitions/:id/contributions": async ({ request, url, response, correlationId }) => {
    const actor = requireActorFromQuery(url);
    if (!actor) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "Actor required", correlationId, retryable: false });
    const parsed = ExhibitionContributionRequestSchema.safeParse(await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "Invalid contribution or removal reason", correlationId, retryable: false });
    try {
      const result = await mutateContribution(url.pathname.split("/")[4]!, actor, parsed.data, correlationId);
      return writeServiceJson(response, 200, result, correlationId);
    } catch (error) {
      if (!(error instanceof ContributionError)) throw error;
      return writeServiceError(response, error.status, { code: error.status === 409 ? "CONFLICT" : "VALIDATION_ERROR", message: error.message, correlationId, retryable: false });
    }
  },
  "GET /v1/room-preview/rooms": async ({ url, response, correlationId }) => {
    const buyerId = url.searchParams.get("buyerId");
    if (!buyerId) return writeServiceJson(response, 200, { items: rooms, total: rooms.length }, correlationId);
    const items = await listBuyerRooms(buyerId);
    return writeServiceJson(response, 200, { items, total: items.length }, correlationId);
  },
  "POST /v1/room-preview/rooms": async ({ request, response, correlationId }) => {
    const parsed = parseBody(CreateBuyerRoomRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const room = await createBuyerRoom(parsed.data);
    return writeServiceJson(response, 201, room, correlationId);
  },
  "PATCH /v1/room-preview/rooms/:id": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(RenameBuyerRoomRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const room = await renameBuyerRoom(parsed.data.buyerId, url.pathname.split("/")[4] ?? "", parsed.data.name);
    return room ? writeServiceJson(response, 200, room, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Layout not found", correlationId, retryable: false });
  },
  "GET /v1/room-preview/rooms/:id/placements": async ({ url, response, correlationId }) => {
    const roomId = url.pathname.split("/")[4] ?? "";
    const items = await listPlacements(roomId);
    return writeServiceJson(response, 200, { items, total: items.length }, correlationId);
  },
  "POST /v1/room-preview/rooms/:id/placements": async ({ request, url, response, correlationId }) => {
    const roomId = url.pathname.split("/")[4] ?? "";
    const parsed = parseBody(CreatePlacementRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const { buyerId, ...placementInput } = parsed.data;
    const placement = await createPlacement(buyerId, { roomId, ...placementInput });
    return placement ? writeServiceJson(response, 201, placement, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Room not found", correlationId, retryable: false });
  },
  "DELETE /v1/room-preview/rooms/:id/placements/:placementId": async ({ url, response, correlationId }) => {
    const buyerId = url.searchParams.get("buyerId");
    const parts = url.pathname.split("/");
    const roomId = parts[4] ?? "";
    const placementId = parts[6] ?? "";
    if (!buyerId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "buyerId is required", correlationId, field: "buyerId", retryable: false });
    const removed = await deletePlacement(buyerId, roomId, placementId);
    return removed ? writeServiceJson(response, 200, { removed: true }, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Placement not found", correlationId, retryable: false });
  },

  "GET /v1/room-preview/exhibitions": async ({ url, response, correlationId }) => {
    const items = await listExhibitions({
      creatorId: url.searchParams.get("creatorId") ?? undefined,
      participantId: url.searchParams.get("participantId") ?? undefined,
      memberId: url.searchParams.get("memberId") ?? undefined,
      inviteeId: url.searchParams.get("inviteeId") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      slug: url.searchParams.get("slug") ?? undefined,
    });
    return writeServiceJson(response, 200, { items, total: items.length }, correlationId);
  },
  "POST /v1/room-preview/exhibitions": async ({ request, response, correlationId }) => {
    const parsed = parseBody(CreateExhibitionRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const stairError = parsed.data.scene ? getSceneStairPlacementError(parsed.data.scene) : null;
    if (stairError) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: stairError, correlationId, field: "scene.stairs", retryable: false });
    const images = parsed.data.scene?.imagePlacements ?? [];
    const slotError = images.map((item) => gallerySlotPlacementError(parsed.data.roomTemplateId, item, images)).find(Boolean);
    if (slotError) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: slotError, correlationId, field: "scene.imagePlacements", retryable: false });
    if (parsed.data.type === "public" && (parsed.data.creatorType !== "admin" || parsed.data.scene?.imagePlacements?.length)) {
      return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "Group exhibitions require an admin and empty artwork scene", correlationId, retryable: false });
    }
    if (parsed.data.type === "private" && (parsed.data.creatorType !== "artist" || parsed.data.scene?.imagePlacements?.length)) {
      return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "Invite-only group exhibitions require an artist host and an empty artwork scene", correlationId, retryable: false });
    }
    const kindError = aiExhibitionCreateError(parsed.data);
    if (kindError) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: kindError, correlationId, field: "contentKind", retryable: false });
    // A public AI exhibition always carries the fixed theme, whatever the caller sent.
    if (parsed.data.contentKind === "ai" && parsed.data.type === "public") parsed.data.themeStyle = AI_EXHIBITION_THEME;
    let exhibition;
    try {
      exhibition = await createExhibition({ ...parsed.data, totalSlots: isGroupExhibition(parsed.data.type) ? getGroupExhibitionSlots(parsed.data.roomTemplateId, parsed.data.scene).length : 0 });
    } catch (error) {
      if (error instanceof RoomLimitError) return writeServiceError(response, 409, { code: "CONFLICT", message: error.message, correlationId, retryable: false });
      throw error;
    }
    return exhibition
      ? writeServiceJson(response, 201, exhibition, correlationId)
      : writeServiceError(response, 409, { code: "CONFLICT", message: "That slug is already in use", correlationId, field: "slug", retryable: false });
  },
  "GET /v1/room-preview/exhibitions/:id": async ({ url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    const exhibition = await findExhibitionById(id);
    return exhibition
      ? writeServiceJson(response, 200, exhibition, correlationId)
      : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Exhibition not found", correlationId, retryable: false });
  },
  "PATCH /v1/room-preview/exhibitions/:id": async ({ request, url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    const parsed = parseBody(UpdateExhibitionRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const existing = await findExhibitionById(id);
    if (!existing) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Exhibition not found", correlationId, retryable: false });
    const { requesterId, requesterRole, ...patch } = parsed.data;
    if (!canManageExhibition(existing, { id: requesterId, role: requesterRole })) {
      return writeServiceError(response, 403, { code: "FORBIDDEN", message: "You do not have permission to edit this exhibition", correlationId, retryable: false });
    }
    const transitionError = patch.status ? exhibitionTransitionError(existing, patch.status) : null;
    if (transitionError) return writeServiceError(response, 409, { code: "CONFLICT", message: transitionError, correlationId, retryable: false });
    if (isGroupExhibition(existing.type) && (patch.scene?.imagePlacements?.length || existing.firstPublishedAt && ["themeStyle", "roomTemplateId", "roomWidth", "roomDepth", "wallColor", "wallSegments", "scene"].some(key => key in patch))) return writeServiceError(response, 409, { code: "CONFLICT", message: "Group exhibition layout is locked", correlationId, retryable: false });
    if (existing.type === "public" && (patch.status === "published" || patch.status === "artists") && !(patch.themeStyle ?? existing.themeStyle)) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "Choose a group exhibition theme in Add Content before publishing", correlationId, retryable: false });
    if ((patch.status === "published" || patch.status === "artists") || (existing.status === "published" && patch.scene)) {
      const scene = patch.scene ?? existing.scene;
      const spawnError = scene ? getViewerSpawnError(scene) : null;
      if (spawnError) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: spawnError, correlationId, field: "scene.viewerSpawn", retryable: false });
    }
    const stairScene = patch.scene ?? existing.scene;
    const stairError = stairScene && (patch.scene || (patch.status === "published" || patch.status === "artists")) ? getSceneStairPlacementError(stairScene, existing.scene) : null;
    if (stairError) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: stairError, correlationId, field: "scene.stairs", retryable: false });
    const templateId = patch.roomTemplateId ?? existing.roomTemplateId;
    if (GALLERY_ARTWORK_SLOTS[templateId]) {
      const published = templateId === existing.roomTemplateId ? await listExhibitionPlacements(id) : [];
      const images = (patch.scene ?? existing.scene)?.imagePlacements ?? [];
      const occupied = [...published, ...images];
      const slotError = occupied.map((item) => gallerySlotPlacementError(templateId, item, occupied)).find(Boolean);
      if (slotError) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: slotError, correlationId, field: "scene.imagePlacements", retryable: false });
    }
    if (isGroupExhibition(existing.type) && (patch.status === "published" || patch.status === "artists") && !getGroupExhibitionSlots(templateId, patch.scene ?? existing.scene).length) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "Add gallery walls with space for artworks before publishing", correlationId, retryable: false });
    let updated;
    try {
      // Opening a private room checks its members and the host's room cap under locks, in the same transaction as the update.
      updated = existing.type === "private" && (patch.status === "published" || patch.status === "artists")
        ? await openPrivateRoom({ id, creatorId: existing.creatorId }, patch)
        : await updateExhibition(id, patch);
    } catch (error) {
      if (!(error instanceof ContributionError)) throw error;
      return writeServiceError(response, error.status, { code: error.status === 404 ? "NOT_FOUND" : "CONFLICT", message: error.message, correlationId, retryable: false });
    }
    return updated
      ? writeServiceJson(response, 200, updated, correlationId)
      : writeServiceError(response, 409, { code: "CONFLICT", message: "That slug is already in use", correlationId, field: "slug", retryable: false });
  },
  "DELETE /v1/room-preview/exhibitions/:id": async ({ url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    const actor = requireActorFromQuery(url);
    if (!actor) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "requesterId and requesterRole are required", correlationId, retryable: false });
    const existing = await findExhibitionById(id);
    if (!existing) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Exhibition not found", correlationId, retryable: false });
    if (!canManageExhibition(existing, actor)) {
      return writeServiceError(response, 403, { code: "FORBIDDEN", message: "You do not have permission to delete this exhibition", correlationId, retryable: false });
    }
    const removed = await deleteExhibition(id);
    return writeServiceJson(response, 200, { removed }, correlationId);
  },
  "GET /v1/room-preview/exhibitions/:id/placements": async ({ url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    const exhibition = await findExhibitionById(id);
    if (!exhibition) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Exhibition not found", correlationId, retryable: false });
    const items = await listExhibitionPlacements(id);
    return writeServiceJson(response, 200, { items, total: items.length }, correlationId);
  },
  "POST /v1/room-preview/exhibitions/:id/placements": async ({ request, url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    const parsed = parseBody(CreateExhibitionPlacementRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const exhibition = await findExhibitionById(id);
    if (!exhibition) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Exhibition not found", correlationId, retryable: false });
    const { requesterId, requesterRole, ...placementInput } = parsed.data;
    const actor = { id: requesterId, role: requesterRole };
    if (isGroupExhibition(exhibition.type)) return writeServiceError(response, 403, { code: "FORBIDDEN", message: "Use the group contribution API", correlationId, retryable: false });
    if (!canManageExhibition(exhibition, actor)) {
      return writeServiceError(response, 403, { code: "FORBIDDEN", message: "You do not have permission to edit this exhibition", correlationId, retryable: false });
    }
    if (!(await canUseArtwork(placementInput.artworkId, actor, correlationId, exhibition.contentKind ?? "regular"))) {
      return writeServiceError(response, 403, { code: "FORBIDDEN", message: exhibition.contentKind === "ai"
        ? "This artwork can't be placed — an AI exhibition hangs only verified AI-generated works that are your own (or, for admins, any artist's)"
        : "This artwork can't be placed — it must be your own (or, for admins, any artist's), verified, and not AI-generated (AI works hang in AI exhibitions)", correlationId, field: "artworkId", retryable: false });
    }
    const occupied = [...await listExhibitionPlacements(id), ...(exhibition.scene?.imagePlacements ?? [])];
    const slotError = gallerySlotPlacementError(exhibition.roomTemplateId, placementInput, occupied);
    if (slotError) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: slotError, correlationId, field: "wallId", retryable: false });
    const placement = await createExhibitionPlacement(id, placementInput);
    return writeServiceJson(response, 201, placement, correlationId);
  },
  "PATCH /v1/room-preview/exhibitions/:id/placements/:placementId": async ({ request, url, response, correlationId }) => {
    const parts = url.pathname.split("/");
    const id = parts[4] ?? "";
    const placementId = parts[6] ?? "";
    const parsed = parseBody(UpdateExhibitionPlacementRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const exhibition = await findExhibitionById(id);
    if (!exhibition) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Exhibition not found", correlationId, retryable: false });
    const { requesterId, requesterRole, ...patch } = parsed.data;
    if (isGroupExhibition(exhibition.type)) return writeServiceError(response, 403, { code: "FORBIDDEN", message: "Use the group contribution API", correlationId, retryable: false });
    if (!canManageExhibition(exhibition, { id: requesterId, role: requesterRole })) {
      return writeServiceError(response, 403, { code: "FORBIDDEN", message: "You do not have permission to edit this exhibition", correlationId, retryable: false });
    }
    const placements = await listExhibitionPlacements(id);
    const current = placements.find((item) => item.id === placementId);
    if (!current) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Placement not found", correlationId, retryable: false });
    const slotError = gallerySlotPlacementError(exhibition.roomTemplateId, { ...current, ...patch }, [...placements, ...(exhibition.scene?.imagePlacements ?? [])]);
    if (slotError) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: slotError, correlationId, field: "wallId", retryable: false });
    const updated = await updateExhibitionPlacement(id, placementId, patch);
    return updated
      ? writeServiceJson(response, 200, updated, correlationId)
      : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Placement not found", correlationId, retryable: false });
  },
  "DELETE /v1/room-preview/exhibitions/:id/placements/:placementId": async ({ url, response, correlationId }) => {
    const parts = url.pathname.split("/");
    const id = parts[4] ?? "";
    const placementId = parts[6] ?? "";
    const actor = requireActorFromQuery(url);
    if (!actor) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "requesterId and requesterRole are required", correlationId, retryable: false });
    const exhibition = await findExhibitionById(id);
    if (!exhibition) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Exhibition not found", correlationId, retryable: false });
    if (isGroupExhibition(exhibition.type)) return writeServiceError(response, 403, { code: "FORBIDDEN", message: "Use the group contribution API", correlationId, retryable: false });
    if (!canManageExhibition(exhibition, actor)) {
      return writeServiceError(response, 403, { code: "FORBIDDEN", message: "You do not have permission to edit this exhibition", correlationId, retryable: false });
    }
    const removed = await deleteExhibitionPlacement(id, placementId);
    return removed
      ? writeServiceJson(response, 200, { removed: true }, correlationId)
      : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Placement not found", correlationId, retryable: false });
  },
  // AI galleries: the admin's switches, and a manual trigger of the same sync the events and the reconcile run.
  "GET /v1/room-preview/ai-gallery/settings": async ({ response, correlationId }) =>
    writeServiceJson(response, 200, { ...(await getAiGallerySettings()), defaultTemplateId: defaultAiTemplateId(), templateIds: Object.keys(GALLERY_ARTWORK_SLOTS) }, correlationId),
  "PATCH /v1/room-preview/ai-gallery/settings": async ({ request, response, correlationId }) => {
    const parsed = parseBody(AiGallerySettingsRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    if (parsed.data.templateId && !GALLERY_ARTWORK_SLOTS[parsed.data.templateId]) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "Unknown gallery template", correlationId, field: "templateId", retryable: false });
    return writeServiceJson(response, 200, await saveAiGallerySettings(parsed.data), correlationId);
  },
  "POST /v1/room-preview/ai-gallery/sync": async ({ request, response, correlationId }) => {
    const parsed = parseBody(AiGallerySyncRequestSchema, await readJson(request).catch(() => ({})));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    try {
      return writeServiceJson(response, 200, await syncAiExhibitions({ createNow: parsed.data.createNow, correlationId }), correlationId);
    } catch {
      return writeServiceError(response, 503, { code: "DEPENDENCY_UNAVAILABLE", message: "The artwork service could not be reached, so nothing was changed", correlationId, retryable: true });
    }
  },
  "GET /v1/room-preview/explore": async ({ url, response, correlationId }) => {
    const parsed = ExploreQuerySchema.safeParse(Object.fromEntries(url.searchParams));
    if (!parsed.success) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "artworkIds must be 1-100 comma-separated UUIDs", correlationId, field: "artworkIds", retryable: false });
    const ids = parsed.data.artworkIds;
    return writeServiceJson(response, 200, { items: buildExploreStatus(ids, await findPublishedExhibitionsFor(ids)) }, correlationId);
  },
  "GET /v1/room-preview/explore/featured": async ({ response, correlationId }) =>
    writeServiceJson(response, 200, { artworkIds: await findFeaturedArtworkIds() }, correlationId),
};

async function ready() {
  const database = (await ping()) ? ("ok" as const) : ("unavailable" as const);
  return { status: database, dependencies: { database } };
}

createServiceServer({ name: "room-preview", version: "v1", port: getPort("ROOM_PREVIEW_PORT", 4107), health, ready, routes, internalToken: process.env.ATELIER_INTERNAL_SERVICE_TOKEN }).listen(getPort("ROOM_PREVIEW_PORT", 4107));

if (process.env.EVENT_BROKER_URL) runOutboxPublisher({ schema: "room_preview", brokerUrl: process.env.EVENT_BROKER_URL, exchange: process.env.EVENT_EXCHANGE ?? "atelier.events.v1", producer: "room-preview", maxAttempts: 2147483647 });

/**
 * Keeps AI exhibitions in step with the AI labels. A label change or a verification is the fast path; the periodic
 * run is the safety net (a missed event, an artist changing the gallery opt-in, the artwork service coming back).
 * The sync is idempotent and takes its own lock, so overlapping runs are harmless, and a failure is only logged:
 * the next run starts from the labels again.
 */
async function runAiSync(reason: string): Promise<void> {
  try {
    const result = await syncAiExhibitions();
    if (result.removed || result.placed || result.created) console.log(`[ai-exhibitions] sync (${reason}): removed=${result.removed} placed=${result.placed} created=${result.created} waiting=${result.leftover}`);
  } catch (error) {
    console.error(`[ai-exhibitions] sync (${reason}) failed, will retry`, error instanceof Error ? error.message : error);
  }
}

if (process.env.EVENT_BROKER_URL) {
  consumeEvents({
    brokerUrl: process.env.EVENT_BROKER_URL,
    exchange: process.env.EVENT_EXCHANGE ?? "atelier.events.v1",
    queue: "atelier.room-preview.ai-labels.v1",
    routingKeys: ["artwork.ai.status.changed", "artwork.verified"],
    dedupSchema: "room_preview",
    handler: async () => undefined,
    afterCommit: async () => runAiSync("event"),
  });
}
const aiSyncIntervalMs = Number(process.env.AI_EXHIBITION_SYNC_INTERVAL_MS ?? 60_000);
if (aiSyncIntervalMs > 0 && process.env.ARTIST_ARTWORK_SERVICE_URL) setInterval(() => { void runAiSync("reconcile"); }, aiSyncIntervalMs).unref();
