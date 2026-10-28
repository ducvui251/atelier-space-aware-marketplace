import { InviteMemberRequestSchema, RespondInviteRequestSchema, type Exhibition, type ExhibitionMember } from "@atelier/contracts";
import { readJson, writeServiceError, writeServiceJson, type ServiceRouteHandler } from "@atelier/config/http";
import { ContributionError } from "./public-exhibition.ts";
import { inviteMember, isAcceptedMember, listMembers, removeMember, respondToInvite } from "./exhibition-members.ts";
import { findExhibitionById } from "./exhibition-repository.ts";
import type { Actor } from "./exhibition-repository.ts";

export function requireActorFromQuery(url: URL): Actor | null {
  const id = url.searchParams.get("requesterId");
  const role = url.searchParams.get("requesterRole");
  if (!id || (role !== "artist" && role !== "admin")) return null;
  return { id, role };
}

type Members = {
  inviteMember: typeof inviteMember; respondToInvite: typeof respondToInvite; removeMember: typeof removeMember;
  listMembers: (id: string) => Promise<ExhibitionMember[]>;
  isAcceptedMember: (id: string, artistId: string) => Promise<boolean>;
  findExhibitionById: (id: string) => Promise<Pick<Exhibition, "id" | "type" | "creatorId"> | null>;
};
const live: Members = { inviteMember, respondToInvite, removeMember, listMembers, isAcceptedMember, findExhibitionById };

const STATUS_CODE: Record<number, string> = { 403: "FORBIDDEN", 404: "NOT_FOUND", 409: "CONFLICT" };

/** The member routes of a private group exhibition: invite, answer, remove or leave, and list. */
export function createMemberRoutes(members: Members = live): Record<string, ServiceRouteHandler> {
  const guarded = (handler: (context: Parameters<ServiceRouteHandler>[0], actor: Actor, id: string) => Promise<unknown>): ServiceRouteHandler => async context => {
    const { url, response, correlationId } = context;
    const actor = requireActorFromQuery(url);
    if (!actor) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "requesterId and requesterRole are required", correlationId, retryable: false });
    try {
      const result = await handler(context, actor, url.pathname.split("/")[4] ?? "");
      if (result !== undefined) writeServiceJson(response, 200, result, correlationId);
    } catch (error) {
      if (!(error instanceof ContributionError)) throw error;
      writeServiceError(response, error.status, { code: STATUS_CODE[error.status] ?? "VALIDATION_ERROR", message: error.message, correlationId, retryable: false });
    }
  };
  const invalid = (context: Parameters<ServiceRouteHandler>[0], message: string) => {
    writeServiceError(context.response, 400, { code: "VALIDATION_ERROR", message, correlationId: context.correlationId, retryable: false });
    return undefined;
  };

  return {
    "GET /v1/room-preview/exhibitions/:id/members": guarded(async (_context, actor, id) => {
      const room = await members.findExhibitionById(id);
      if (!room) throw new ContributionError(404, "Exhibition not found");
      const allowed = actor.role === "admin" || actor.id === room.creatorId || await members.isAcceptedMember(id, actor.id);
      if (!allowed) throw new ContributionError(403, "Only the group can see its members");
      return { items: await members.listMembers(id) };
    }),
    "POST /v1/room-preview/exhibitions/:id/members": guarded(async (context, actor, id) => {
      const parsed = InviteMemberRequestSchema.safeParse(await readJson(context.request));
      if (!parsed.success) return invalid(context, "artistId must be an artist id");
      return members.inviteMember(id, actor, parsed.data.artistId, context.correlationId);
    }),
    "POST /v1/room-preview/exhibitions/:id/members/respond": guarded(async (context, actor, id) => {
      const parsed = RespondInviteRequestSchema.safeParse(await readJson(context.request));
      if (!parsed.success) return invalid(context, "accept must be true or false");
      return members.respondToInvite(id, actor, parsed.data.accept, context.correlationId);
    }),
    "DELETE /v1/room-preview/exhibitions/:id/members/:artistId": guarded((context, actor, id) =>
      members.removeMember(id, actor, context.url.pathname.split("/")[6] ?? "", context.correlationId)),
  };
}
