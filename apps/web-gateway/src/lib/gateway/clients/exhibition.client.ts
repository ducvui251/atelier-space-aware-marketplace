import type {
  CreateExhibitionBuilderRequest,
  CreateExhibitionPlacementRequest,
  Exhibition,
  ExhibitionMember,
  ExhibitionPlacement,
  UpdateExhibitionBuilderRequest,
  UpdateExhibitionPlacementRequest,
} from "@atelier/contracts";
import { requestService, ServiceClientError } from "../http-client";
import { findArtist, listPremadeArtworks } from "./artwork.client";
import { withVisibleHosts } from "@/lib/exhibition-visibility";
import { premadeExhibitionPreview, PREMADE_MODEL_ARTWORKS } from "@/components/exhibitions/premade-model-artworks";

async function withModelArtworkPreviews(exhibitions: Exhibition[]): Promise<Exhibition[]> {
  if (!exhibitions.some(exhibition => PREMADE_MODEL_ARTWORKS[exhibition.roomTemplateId])) return exhibitions;
  const catalog = await listPremadeArtworks().catch(() => []);
  if (!catalog.length) return exhibitions;
  return Promise.all(exhibitions.map(async exhibition => {
    if (!PREMADE_MODEL_ARTWORKS[exhibition.roomTemplateId]) return exhibition;
    try {
      return premadeExhibitionPreview(exhibition, catalog, await listExhibitionPlacements(exhibition.id));
    } catch {
      return exhibition;
    }
  }));
}

interface ListResponse<T> {
  items: T[];
  total: number;
}

export interface ExhibitionActor {
  id: string;
  role: "artist" | "admin";
}

export async function findExhibitionBySlug(slug: string): Promise<Exhibition | null> {
  const result = await requestService<ListResponse<Exhibition>>(
    "room-preview",
    `/v1/room-preview/exhibitions?slug=${encodeURIComponent(slug)}`,
  );
  return result.items[0] ?? null;
}

/** Published only — a creator's drafts/archived exhibitions are never public. */
export async function listPublishedExhibitionsByCreator(creatorId: string): Promise<Exhibition[]> {
  const result = await requestService<ListResponse<Exhibition>>(
    "room-preview",
    `/v1/room-preview/exhibitions?creatorId=${encodeURIComponent(creatorId)}&status=published`,
  );
  return withModelArtworkPreviews(result.items);
}

export async function listArtistOpenExhibitions(): Promise<Exhibition[]> {
  const result = await requestService<ListResponse<Exhibition>>("room-preview", "/v1/room-preview/exhibitions?status=artists");
  return withVisibleHosts(result.items.filter(exhibition => exhibition.type === "public"), hostId => findArtist(hostId).then(artist => artist?.suspended === true));
}

export async function listPublishedExhibitions(): Promise<Exhibition[]> {
  const result = await requestService<ListResponse<Exhibition>>(
    "room-preview",
    "/v1/room-preview/exhibitions?status=published",
  );
  // A suspended artist's group room is hidden from visitors.
  return withModelArtworkPreviews(await withVisibleHosts(result.items, hostId => findArtist(hostId).then(artist => artist?.suspended === true)));
}

export async function listExhibitionPlacements(exhibitionId: string): Promise<ExhibitionPlacement[]> {
  const result = await requestService<ListResponse<ExhibitionPlacement>>(
    "room-preview",
    `/v1/room-preview/exhibitions/${encodeURIComponent(exhibitionId)}/placements`,
  );
  return result.items;
}

const roomPath = (id: string) => `/v1/room-preview/exhibitions/${encodeURIComponent(id)}`;
const asActor = (actor: ExhibitionActor) => `requesterId=${encodeURIComponent(actor.id)}&requesterRole=${actor.role}`;

/** Private rooms this artist has joined (accepted). */
export async function listMemberExhibitions(artistId: string): Promise<Exhibition[]> {
  return (await requestService<ListResponse<Exhibition>>("room-preview", `/v1/room-preview/exhibitions?memberId=${encodeURIComponent(artistId)}`)).items;
}

/** Private rooms this artist has been invited to and has not answered yet. */
export async function listInvitedExhibitions(artistId: string): Promise<Exhibition[]> {
  return (await requestService<ListResponse<Exhibition>>("room-preview", `/v1/room-preview/exhibitions?inviteeId=${encodeURIComponent(artistId)}`)).items;
}

export async function listExhibitionMembers(id: string, actor: ExhibitionActor): Promise<ExhibitionMember[]> {
  return (await requestService<ListResponse<ExhibitionMember>>("room-preview", `${roomPath(id)}/members?${asActor(actor)}`)).items;
}

export async function inviteExhibitionMember(id: string, actor: ExhibitionActor, artistId: string): Promise<ExhibitionMember> {
  return requestService<ExhibitionMember>("room-preview", `${roomPath(id)}/members?${asActor(actor)}`, { method: "POST", body: { artistId } });
}

export async function respondToExhibitionInvite(id: string, actor: ExhibitionActor, accept: boolean): Promise<ExhibitionMember> {
  return requestService<ExhibitionMember>("room-preview", `${roomPath(id)}/members/respond?${asActor(actor)}`, { method: "POST", body: { accept } });
}

export async function removeExhibitionMember(id: string, actor: ExhibitionActor, artistId: string): Promise<{ removed: boolean }> {
  return requestService<{ removed: boolean }>("room-preview", `${roomPath(id)}/members/${encodeURIComponent(artistId)}?${asActor(actor)}`, { method: "DELETE" });
}

export async function listManageableExhibitions(actor: ExhibitionActor): Promise<Exhibition[]> {
  const query = actor.role === "artist" ? `?creatorId=${encodeURIComponent(actor.id)}` : "";
  const owned = (await requestService<ListResponse<Exhibition>>("room-preview", `/v1/room-preview/exhibitions${query}`)).items;
  if (actor.role !== "artist") return owned;
  const [joined, member, open] = await Promise.all([
    requestService<ListResponse<Exhibition>>("room-preview", `/v1/room-preview/exhibitions?participantId=${encodeURIComponent(actor.id)}`),
    listMemberExhibitions(actor.id),
    // Group rooms still taking artworks are listed before the artist joins, so they can be found.
    listArtistOpenExhibitions(),
  ]);
  // A member sees the group once the host has opened it for members; a draft stays the host's.
  const all = [...owned, ...joined.items.filter(exhibition => exhibition.status === "artists" || exhibition.status === "published"), ...member.filter(exhibition => exhibition.status !== "draft"), ...open.map(exhibition => ({ ...exhibition, openToJoin: true }))];
  // The first copy of a room wins, so one the artist already has a part in is never marked open to join.
  return all.filter((exhibition, index) => all.findIndex(other => other.id === exhibition.id) === index);
}

export async function createManagedExhibition(actor: ExhibitionActor, input: CreateExhibitionBuilderRequest): Promise<Exhibition> {
  return requestService<Exhibition>("room-preview", "/v1/room-preview/exhibitions", {
    method: "POST",
    body: { ...input, creatorType: actor.role, creatorId: actor.id },
  });
}

export async function findExhibitionById(id: string): Promise<Exhibition | null> {
  try {
    return await requestService<Exhibition>("room-preview", `/v1/room-preview/exhibitions/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ServiceClientError && error.status === 404) return null;
    throw error;
  }
}

export async function updateManagedExhibition(id: string, actor: ExhibitionActor, input: UpdateExhibitionBuilderRequest): Promise<Exhibition> {
  return requestService<Exhibition>("room-preview", `/v1/room-preview/exhibitions/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { ...input, requesterId: actor.id, requesterRole: actor.role },
  });
}

export async function deleteManagedExhibition(id: string, actor: ExhibitionActor): Promise<{ removed: boolean }> {
  const query = new URLSearchParams({ requesterId: actor.id, requesterRole: actor.role });
  return requestService<{ removed: boolean }>(
    "room-preview",
    `/v1/room-preview/exhibitions/${encodeURIComponent(id)}?${query}`,
    { method: "DELETE" },
  );
}

export async function createManagedExhibitionPlacement(
  id: string,
  actor: ExhibitionActor,
  input: Omit<CreateExhibitionPlacementRequest, "requesterId" | "requesterRole">,
): Promise<ExhibitionPlacement> {
  return requestService<ExhibitionPlacement>("room-preview", `/v1/room-preview/exhibitions/${encodeURIComponent(id)}/placements`, {
    method: "POST",
    body: { ...input, requesterId: actor.id, requesterRole: actor.role },
  });
}

export async function updateManagedExhibitionPlacement(
  id: string,
  placementId: string,
  actor: ExhibitionActor,
  input: Omit<UpdateExhibitionPlacementRequest, "requesterId" | "requesterRole">,
): Promise<ExhibitionPlacement> {
  return requestService<ExhibitionPlacement>(
    "room-preview",
    `/v1/room-preview/exhibitions/${encodeURIComponent(id)}/placements/${encodeURIComponent(placementId)}`,
    { method: "PATCH", body: { ...input, requesterId: actor.id, requesterRole: actor.role } },
  );
}

export async function deleteManagedExhibitionPlacement(id: string, placementId: string, actor: ExhibitionActor): Promise<{ removed: boolean }> {
  const query = new URLSearchParams({ requesterId: actor.id, requesterRole: actor.role });
  return requestService<{ removed: boolean }>(
    "room-preview",
    `/v1/room-preview/exhibitions/${encodeURIComponent(id)}/placements/${encodeURIComponent(placementId)}?${query}`,
    { method: "DELETE" },
  );
}

/** The admin switches for the AI galleries the system opens and fills on its own, plus the template choices. */
export interface AiGalleryConfig { autoCreate: boolean; templateId: string | null; defaultTemplateId: string; templateIds: string[] }

export function getAiGalleryConfig() {
  return requestService<AiGalleryConfig>("room-preview", "/v1/room-preview/ai-gallery/settings");
}

export function saveAiGalleryConfig(input: { autoCreate?: boolean; templateId?: string | null }) {
  return requestService<{ autoCreate: boolean; templateId: string | null }>("room-preview", "/v1/room-preview/ai-gallery/settings", { method: "PATCH", body: input });
}

/** Hang AI works now; createNow also opens a room for a partial batch. A slow sync (many works) gets a longer timeout. */
export function syncAiGalleries(input: { createNow?: boolean } = {}) {
  return requestService<{ removed: number; placed: number; created: number; leftover: number }>("room-preview", "/v1/room-preview/ai-gallery/sync", { method: "POST", body: input, timeoutMs: 20000 });
}
