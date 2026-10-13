import { createServiceServer, getPort, readJson, writeServiceError, writeServiceJson, type ServiceRouteHandler } from "@atelier/config/http";
import { verifyPrincipal } from "@atelier/config/principal";
import { AccountNamesQuerySchema, AccountNamesResponseSchema, AccountSyncRequestSchema, AccountUpdateRequestSchema, AccountUserIdsQuerySchema, AdminUsersQuerySchema, ReactivateUserRequestSchema, SuspendUserRequestSchema, parseBody } from "@atelier/contracts";
import { ping } from "@atelier/persistence";
import { health } from "./health.ts";
import { findByAuthUserId, findNames, syncAuthUser, updateProfile } from "./infrastructure/account-repository.ts";
import { findUserById, findUsersByIds, listAdminActions, listUsers, setSuspension, type SuspensionError } from "./infrastructure/user-admin-repository.ts";

/**
 * The caller's own identity, verified from the signed `x-principal` header
 * the Gateway attaches after validating the Supabase session (G-19) — never
 * a plain caller-supplied value, since that would let anyone holding the
 * shared internal-service token impersonate any user.
 */
function requirePrincipal(request: import("node:http").IncomingMessage): string | null {
  const header = request.headers["x-principal"];
  return verifyPrincipal(Array.isArray(header) ? header[0] : header);
}

const SUSPENSION_ERRORS: Record<SuspensionError, { status: number; code: string; message: string }> = {
  NOT_FOUND: { status: 404, code: "NOT_FOUND", message: "Account not found" },
  ACTOR_NOT_ADMIN: { status: 403, code: "FORBIDDEN", message: "Only an admin account can suspend or reactivate" },
  SELF: { status: 403, code: "CANNOT_SUSPEND_SELF", message: "You cannot suspend your own account" },
  ADMIN_TARGET: { status: 403, code: "CANNOT_SUSPEND_ADMIN", message: "Admin accounts cannot be suspended" },
};

const routes: Record<string, ServiceRouteHandler> = {
  "GET /v1/account/me": async ({ request, response, correlationId }) => {
    const authUserId = requirePrincipal(request);
    if (!authUserId) return writeServiceError(response, 401, { code: "UNAUTHORIZED", message: "A valid signed principal is required", correlationId, retryable: false });
    const user = await findByAuthUserId(authUserId, correlationId);
    if (!user) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Account not found", correlationId, retryable: false });
    return writeServiceJson(response, 200, { user }, correlationId);
  },
  "POST /v1/account/users/sync": async ({ request, response, correlationId }) => {
    const parsed = parseBody(AccountSyncRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const user = await syncAuthUser(parsed.data, correlationId);
    return writeServiceJson(response, 200, { user }, correlationId);
  },
  "GET /v1/account/users/names": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AccountNamesQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, AccountNamesResponseSchema.parse({ items: await findNames(parsed.data.ids) }), correlationId);
  },
  "GET /v1/account/users": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AdminUsersQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, await listUsers(parsed.data), correlationId);
  },
  "GET /v1/account/users/by-ids": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AccountUserIdsQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, { items: await findUsersByIds(parsed.data.ids) }, correlationId);
  },
  "GET /v1/account/users/:id": async ({ url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    const user = await findUserById(id);
    if (!user) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Account not found", correlationId, retryable: false });
    return writeServiceJson(response, 200, { user, actions: await listAdminActions(id) }, correlationId);
  },
  "POST /v1/account/users/:id/suspend": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(SuspendUserRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const result = await setSuspension(url.pathname.split("/")[4] ?? "", parsed.data.actorAuthUserId, parsed.data.reason);
    if ("error" in result) return writeServiceError(response, SUSPENSION_ERRORS[result.error].status, { ...SUSPENSION_ERRORS[result.error], correlationId, retryable: false });
    return writeServiceJson(response, 200, result, correlationId);
  },
  "POST /v1/account/users/:id/reactivate": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(ReactivateUserRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const result = await setSuspension(url.pathname.split("/")[4] ?? "", parsed.data.actorAuthUserId, null);
    if ("error" in result) return writeServiceError(response, SUSPENSION_ERRORS[result.error].status, { ...SUSPENSION_ERRORS[result.error], correlationId, retryable: false });
    return writeServiceJson(response, 200, result, correlationId);
  },
  "PATCH /v1/account/me": async ({ request, response, correlationId }) => {
    const authUserId = requirePrincipal(request);
    if (!authUserId) return writeServiceError(response, 401, { code: "UNAUTHORIZED", message: "A valid signed principal is required", correlationId, retryable: false });
    const parsed = parseBody(AccountUpdateRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const user = await updateProfile(authUserId, parsed.data, correlationId);
    if (!user) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Account not found", correlationId, retryable: false });
    return writeServiceJson(response, 200, { user }, correlationId);
  },
};

async function ready() {
  const database = (await ping()) ? ("ok" as const) : ("unavailable" as const);
  return { status: database, dependencies: { database } };
}

createServiceServer({ name: "account", version: "v1", health, ready, routes, internalToken: process.env.ATELIER_INTERNAL_SERVICE_TOKEN }).listen(getPort("ACCOUNT_PORT", 4101));
