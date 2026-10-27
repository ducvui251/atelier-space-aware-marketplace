import { createServiceServer, getPort, readJson, writeServiceError, writeServiceJson, type ServiceRouteHandler } from "@atelier/config/http";
import { verifyPrincipal } from "@atelier/config/principal";
import { AddressInputSchema, AddressUpdateSchema, MAX_ADDRESSES, AccountNamesQuerySchema, AccountNamesResponseSchema, AccountSyncRequestSchema, AccountUpdateRequestSchema, AccountUserIdsQuerySchema, AdminUsersQuerySchema, ReactivateUserRequestSchema, SuspendUserRequestSchema, SuspensionReportRequestSchema, parseBody } from "@atelier/contracts";
import { notifyAdmin } from "@atelier/config/admin-notify";
import { ping } from "@atelier/persistence";
import { health } from "./health.ts";
import { findByAuthUserId, findNames, syncAuthUser, updateProfile } from "./infrastructure/account-repository.ts";
import { createAddress, deleteAddress, listAddresses, updateAddress, type AddressError } from "./infrastructure/address-repository.ts";
import { fileSuspensionReport, getReportStatus, listSuspensionReports, type ReportError } from "./infrastructure/suspension-report-repository.ts";
import { findUserById, findUsersByAuthIds, findUsersByIds, listAdminActions, listUsers, setSuspension, type SuspensionError } from "./infrastructure/user-admin-repository.ts";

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

const REPORT_ERRORS: Record<ReportError, { status: number; code: string; message: string }> = {
  NOT_FOUND: { status: 404, code: "NOT_FOUND", message: "Account not found" },
  NOT_SUSPENDED: { status: 403, code: "NOT_SUSPENDED", message: "Only a suspended account can file a report" },
  NOT_ARTIST: { status: 403, code: "NOT_ARTIST", message: "Only an artist account can file a report" },
  TOO_SOON: { status: 429, code: "TOO_SOON", message: "You can file one report every 24 hours" },
};

function addressError(response: Parameters<ServiceRouteHandler>[0]["response"], correlationId: string, error: AddressError) {
  return error === "TOO_MANY"
    ? writeServiceError(response, 409, { code: "TOO_MANY_ADDRESSES", message: `You can save up to ${MAX_ADDRESSES} addresses. Delete one first.`, correlationId, retryable: false })
    : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Address not found", correlationId, retryable: false });
}

const routes: Record<string, ServiceRouteHandler> = {
  "GET /v1/account/me": async ({ request, response, correlationId }) => {
    const authUserId = requirePrincipal(request);
    if (!authUserId) return writeServiceError(response, 401, { code: "UNAUTHORIZED", message: "A valid signed principal is required", correlationId, retryable: false });
    const user = await findByAuthUserId(authUserId, correlationId);
    if (!user) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Account not found", correlationId, retryable: false });
    return writeServiceJson(response, 200, { user }, correlationId);
  },
  "POST /v1/account/me/suspension-report": async ({ request, response, correlationId }) => {
    const authUserId = requirePrincipal(request);
    if (!authUserId) return writeServiceError(response, 401, { code: "UNAUTHORIZED", message: "A valid signed principal is required", correlationId, retryable: false });
    const parsed = parseBody(SuspensionReportRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const result = await fileSuspensionReport(authUserId, parsed.data.message);
    if ("error" in result) {
      const failure = REPORT_ERRORS[result.error];
      // The 429 also tells the caller when to come back, which the standard error body has no room for.
      if (result.nextReportAt) return writeServiceJson(response, failure.status, { error: failure.message, code: failure.code, correlationId, retryable: false, nextReportAt: result.nextReportAt }, correlationId);
      return writeServiceError(response, failure.status, { ...failure, correlationId, retryable: false });
    }
    void notifyAdmin({ type: "SuspensionReport", title: "A suspended artist wrote to you", body: result.report.message.slice(0, 300), link: `/admin/users/${result.userId}` });
    return writeServiceJson(response, 201, { report: result.report }, correlationId);
  },
  "GET /v1/account/me/suspension-report": async ({ request, response, correlationId }) => {
    const authUserId = requirePrincipal(request);
    if (!authUserId) return writeServiceError(response, 401, { code: "UNAUTHORIZED", message: "A valid signed principal is required", correlationId, retryable: false });
    const status = await getReportStatus(authUserId);
    if (!status) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Account not found", correlationId, retryable: false });
    return writeServiceJson(response, 200, status, correlationId);
  },
  "GET /v1/account/me/addresses": async ({ request, response, correlationId }) => {
    const authUserId = requirePrincipal(request);
    if (!authUserId) return writeServiceError(response, 401, { code: "UNAUTHORIZED", message: "A valid signed principal is required", correlationId, retryable: false });
    return writeServiceJson(response, 200, { items: await listAddresses(authUserId) }, correlationId);
  },
  "POST /v1/account/me/addresses": async ({ request, response, correlationId }) => {
    const authUserId = requirePrincipal(request);
    if (!authUserId) return writeServiceError(response, 401, { code: "UNAUTHORIZED", message: "A valid signed principal is required", correlationId, retryable: false });
    const parsed = parseBody(AddressInputSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const result = await createAddress(authUserId, parsed.data);
    return "error" in result ? addressError(response, correlationId, result.error) : writeServiceJson(response, 201, result, correlationId);
  },
  "PATCH /v1/account/me/addresses/:id": async ({ request, url, response, correlationId }) => {
    const authUserId = requirePrincipal(request);
    if (!authUserId) return writeServiceError(response, 401, { code: "UNAUTHORIZED", message: "A valid signed principal is required", correlationId, retryable: false });
    const parsed = parseBody(AddressUpdateSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const result = await updateAddress(authUserId, url.pathname.split("/")[5] ?? "", parsed.data);
    return "error" in result ? addressError(response, correlationId, result.error) : writeServiceJson(response, 200, result, correlationId);
  },
  "DELETE /v1/account/me/addresses/:id": async ({ request, url, response, correlationId }) => {
    const authUserId = requirePrincipal(request);
    if (!authUserId) return writeServiceError(response, 401, { code: "UNAUTHORIZED", message: "A valid signed principal is required", correlationId, retryable: false });
    const result = await deleteAddress(authUserId, url.pathname.split("/")[5] ?? "");
    return "error" in result ? addressError(response, correlationId, result.error) : writeServiceJson(response, 200, result, correlationId);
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
  "GET /v1/account/users/by-auth-ids": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AccountUserIdsQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, { items: await findUsersByAuthIds(parsed.data.ids) }, correlationId);
  },
  "GET /v1/account/users/:id": async ({ url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    const user = await findUserById(id);
    if (!user) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Account not found", correlationId, retryable: false });
    return writeServiceJson(response, 200, { user, actions: await listAdminActions(id), reports: await listSuspensionReports(id) }, correlationId);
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
