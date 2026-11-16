import { createServiceServer, getPort, readJson, writeServiceError, writeServiceJson, type ServiceRouteHandler } from "@atelier/config/http";
import { AdminNotificationCreateSchema, MusicTrackCreateSchema, OrderAddressUpdateRequestSchema, SiteMusicSchema, SiteBannerUpdateSchema, AdminArtistsQuerySchema, AdminArtworksQuerySchema, AdminOrdersQuerySchema, AdminUserListQuerySchema, ReactivateUserRequestSchema, SuspendUserRequestSchema, CreateComplaintRequestSchema, ComplaintsByReporterQuerySchema, ResolveComplaintRequestSchema, parseBody } from "@atelier/contracts";
import { ArtworkPublishedPayloadSchema, ArtworkResubmittedPayloadSchema, OrderCompletedPayloadSchema, OrderCreatedPayloadSchema, OrderShippedPayloadSchema, ReturnRequestedPayloadSchema, PaymentFailedPayloadSchema, PaymentSucceededPayloadSchema } from "@atelier/contracts/events";
import { consumeEvents, type ConsumedEvent } from "@atelier/events";
import { ping, type PoolClient } from "@atelier/persistence";
import { InternalServiceError, requestInternalService } from "@atelier/config/service-client";
import { health } from "./health.ts";
import { notifyReporter } from "./infrastructure/complaint-notify.ts";
import { decideReturn, openReturnComplaint } from "./infrastructure/return-complaints.ts";
import { removeArtwork } from "./infrastructure/artwork-removal.ts";
import { buildComplaintDetail } from "./infrastructure/complaint-detail.ts";
import { buildUserDetail, buildUserList, changeSuspension } from "./infrastructure/user-directory.ts";
import { getSiteBanner, saveSiteBanner } from "./infrastructure/site-settings.ts";
import { createTrack, deleteTrack, getHomeMusic, listTracks, setHomeMusic } from "./infrastructure/music-library.ts";
import { createComplaint, dropOrderFeedRow, findComplaint, getAdminArtists, getAdminArtwork, getAdminArtworks, getAdminOrders, getStats, insertNotification, listComplaints, listComplaintsByReporter, listNotifications, markAllNotificationsRead, markNotificationRead, markOrderFeedFailed, markOrderFeedPaid, markOrderFeedShipped, markOrderFeedCompleted, resolveComplaint, upsertOrderFeedCreated } from "./infrastructure/admin-repository.ts";

async function source<T>(path: string): Promise<T> {
  const baseUrl = process.env.ARTIST_ARTWORK_SERVICE_URL ?? "http://localhost:4103";
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, { headers: process.env.ATELIER_INTERNAL_SERVICE_TOKEN ? { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN } : {} });
  if (!response.ok) throw new Error(`Artist artwork service returned ${response.status}`);
  return response.json() as Promise<T>;
}

/** An account-service refusal (404 unknown account, 403 not allowed) passes through with its status; anything else bubbles up as a server error. */
function accountError(error: unknown, response: Parameters<ServiceRouteHandler>[0]["response"], correlationId: string) {
  if (error instanceof InternalServiceError && (error.status === 404 || error.status === 403)) {
    return writeServiceError(response, error.status, { code: error.status === 404 ? "NOT_FOUND" : "FORBIDDEN", message: error.status === 404 ? "Account not found" : "That account cannot be suspended", correlationId, retryable: false });
  }
  throw error;
}

/** A commerce answer for an order action (404 unknown order, 409 refused with its reason) passes through with its message; anything else bubbles up. */
function orderActionError(error: unknown, response: Parameters<ServiceRouteHandler>[0]["response"], correlationId: string) {
  if (error instanceof InternalServiceError && (error.status === 404 || error.status === 409)) {
    return writeServiceError(response, error.status, { code: error.status === 404 ? "NOT_FOUND" : "NOT_ALLOWED", message: error.message, correlationId, retryable: false });
  }
  throw error;
}

const routes: Record<string, ServiceRouteHandler> = {
  "GET /v1/admin/verification-queue": async ({ response, correlationId }) => {
    const [artists, artworks] = await Promise.all([source<{ items: Array<{ verificationStatus: string }> }>("/v1/artist-artwork/artists?status=all"), source<{ items: Array<{ verificationStatus: string }> }>("/v1/artist-artwork/artworks?status=all")]);
    return writeServiceJson(response, 200, { artists: artists.items.filter((item) => item.verificationStatus === "pending"), artworks: artworks.items.filter((item) => item.verificationStatus === "pending") }, correlationId);
  },
  "GET /v1/admin/site-banner": async ({ response, correlationId }) => writeServiceJson(response, 200, await getSiteBanner(), correlationId),
  "PUT /v1/admin/site-banner": async ({ request, response, correlationId }) => {
    const parsed = parseBody(SiteBannerUpdateSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    await saveSiteBanner(parsed.data);
    return writeServiceJson(response, 200, await getSiteBanner(), correlationId);
  },
  "GET /v1/admin/music/tracks": async ({ response, correlationId }) => { const items = await listTracks(); return writeServiceJson(response, 200, { items, total: items.length }, correlationId); },
  "POST /v1/admin/music/tracks": async ({ request, response, correlationId }) => {
    const parsed = parseBody(MusicTrackCreateSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const track = await createTrack(parsed.data);
    if (track === "full") return writeServiceError(response, 409, { code: "LIBRARY_FULL", message: "The music library is full. Delete a track first.", correlationId, retryable: false });
    return writeServiceJson(response, 201, track, correlationId);
  },
  "DELETE /v1/admin/music/tracks/:id": async ({ url, response, correlationId }) => writeServiceJson(response, 200, { removed: await deleteTrack(url.pathname.split("/")[5] ?? "") }, correlationId),
  "GET /v1/admin/site-music": async ({ response, correlationId }) => writeServiceJson(response, 200, await getHomeMusic(), correlationId),
  "PUT /v1/admin/site-music": async ({ request, response, correlationId }) => {
    const parsed = parseBody(SiteMusicSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const saved = await setHomeMusic(parsed.data.trackId);
    if (saved === "unknown") return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "That track is not in the library", correlationId, field: "trackId", retryable: false });
    return writeServiceJson(response, 200, saved, correlationId);
  },
  "GET /v1/admin/stats": async ({ url, response, correlationId }) => writeServiceJson(response, 200, await getStats({ analytics: url.searchParams.get("include") === "analytics" }), correlationId),
  "GET /v1/admin/complaints": async ({ response, correlationId }) => { const items = await listComplaints(); return writeServiceJson(response, 200, { items, total: items.length }, correlationId); },
  "GET /v1/admin/complaints/by-reporter": async ({ url, response, correlationId }) => {
    const parsed = parseBody(ComplaintsByReporterQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, { items: await listComplaintsByReporter(parsed.data.reporterId) }, correlationId);
  },
  "POST /v1/admin/complaints": async ({ request, response, correlationId }) => {
    const parsed = parseBody(CreateComplaintRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 201, await createComplaint({ authUserId: parsed.data.reporterId, orderId: parsed.data.orderId, artworkId: parsed.data.artworkId, reason: parsed.data.reason, evidenceUrl: parsed.data.evidenceUrl, kind: parsed.data.kind, aiScore: parsed.data.aiScore, aiModel: parsed.data.aiModel }), correlationId);
  },
  "POST /v1/admin/complaints/:id/resolve": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(ResolveComplaintRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const complaintId = url.pathname.split("/")[4] ?? "";
    // An artist's dispute of an AI label is settled on the artwork first: upholding the dispute (resolved) clears the
    // work as human-made, rejecting it confirms the label. A decision that cannot be applied leaves the complaint open
    // so the admin can try again; "already decided" (409) is fine, the artwork is where it should be.
    const existing = await findComplaint(complaintId);
    if (existing?.kind === "ai_flag_dispute" && existing.artworkId && existing.status === "open") {
      try {
        await requestInternalService("artist-artwork", `/v1/artist-artwork/artworks/${encodeURIComponent(existing.artworkId)}/ai-status`, {
          method: "POST", body: { status: parsed.data.status === "resolved" ? "cleared" : "confirmed_ai", reviewerId: parsed.data.reviewerId }, correlationId,
        });
      } catch (error) {
        if (!(error instanceof InternalServiceError && error.status === 409)) {
          return writeServiceError(response, 502, { code: "DEPENDENCY_UNAVAILABLE", message: "The artwork's AI label could not be updated, so the dispute is still open", correlationId, retryable: true });
        }
      }
    }
    // A buyer's return request is settled with Commerce first (approved or not); if Commerce cannot be told, the complaint stays open.
    const decision = await decideReturn(existing, parsed.data.status, correlationId);
    if (decision === "decided") return writeServiceError(response, 409, { code: "CONFLICT", message: "This return has already been decided", correlationId, retryable: false });
    if (decision === "unavailable") {
      return writeServiceError(response, 502, { code: "DEPENDENCY_UNAVAILABLE", message: "The order could not be told about the decision, so the return request is still open", correlationId, retryable: true });
    }
    const complaint = await resolveComplaint(complaintId, parsed.data.status, parsed.data.note);
    if (complaint) await notifyReporter(complaint);
    return complaint ? writeServiceJson(response, 200, complaint, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Complaint not found", correlationId, retryable: false });
  },
  "GET /v1/admin/orders": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AdminOrdersQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, await getAdminOrders(parsed.data), correlationId);
  },
  "DELETE /v1/admin/orders/:id": async ({ url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    try {
      const result = await requestInternalService<{ ok: boolean }>("commerce", `/v1/commerce/orders/${encodeURIComponent(id)}`, { method: "DELETE", correlationId });
      await dropOrderFeedRow(id);
      return writeServiceJson(response, 200, result, correlationId);
    } catch (error) {
      return orderActionError(error, response, correlationId);
    }
  },
  "POST /v1/admin/orders/:id/cancel": async ({ url, response, correlationId }) => {
    try {
      return writeServiceJson(response, 200, await requestInternalService("commerce", `/v1/commerce/orders/${encodeURIComponent(url.pathname.split("/")[4] ?? "")}/admin-cancel`, { method: "POST", correlationId }), correlationId);
    } catch (error) {
      return orderActionError(error, response, correlationId);
    }
  },
  "PATCH /v1/admin/orders/:id/shipping-address": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(OrderAddressUpdateRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    try {
      return writeServiceJson(response, 200, await requestInternalService("commerce", `/v1/commerce/orders/${encodeURIComponent(url.pathname.split("/")[4] ?? "")}/shipping-address`, { method: "PATCH", body: parsed.data, correlationId }), correlationId);
    } catch (error) {
      return orderActionError(error, response, correlationId);
    }
  },
  "GET /v1/admin/users": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AdminUserListQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, await buildUserList(parsed.data), correlationId);
  },
  "GET /v1/admin/users/:id": async ({ url, response, correlationId }) => {
    try {
      return writeServiceJson(response, 200, await buildUserDetail(url.pathname.split("/")[4] ?? "", listComplaintsByReporter), correlationId);
    } catch (error) {
      return accountError(error, response, correlationId);
    }
  },
  "POST /v1/admin/users/:id/suspend": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(SuspendUserRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    try {
      return writeServiceJson(response, 200, await changeSuspension(url.pathname.split("/")[4] ?? "", parsed.data.actorAuthUserId, parsed.data.reason), correlationId);
    } catch (error) {
      return accountError(error, response, correlationId);
    }
  },
  "POST /v1/admin/users/:id/reactivate": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(ReactivateUserRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    try {
      return writeServiceJson(response, 200, await changeSuspension(url.pathname.split("/")[4] ?? "", parsed.data.actorAuthUserId, null), correlationId);
    } catch (error) {
      return accountError(error, response, correlationId);
    }
  },
  "GET /v1/admin/complaints/:id": async ({ url, response, correlationId }) => {
    const complaint = await findComplaint(url.pathname.split("/")[4] ?? "");
    if (!complaint) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Complaint not found", correlationId, retryable: false });
    return writeServiceJson(response, 200, await buildComplaintDetail(complaint), correlationId);
  },
  "GET /v1/admin/artworks": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AdminArtworksQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, await getAdminArtworks(parsed.data), correlationId);
  },
  "DELETE /v1/admin/artworks/:id": async ({ url, response, correlationId }) => {
    const result = await removeArtwork(url.pathname.split("/")[4] ?? "");
    if ("ok" in result) return writeServiceJson(response, 200, { deleted: true }, correlationId);
    const failure = {
      HAS_ORDERS: { status: 409, code: "HAS_ORDERS", message: "This artwork has orders, so it cannot be deleted. Reject it instead to take it off the site." },
      RESERVED: { status: 409, code: "RESERVED", message: "This artwork is being bought right now or was sold, so it cannot be deleted." },
      NOT_FOUND: { status: 404, code: "NOT_FOUND", message: "Artwork not found" },
    }[result.error];
    return writeServiceError(response, failure.status, { code: failure.code, message: failure.message, correlationId, retryable: false });
  },
  "GET /v1/admin/artworks/:id": async ({ url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    try {
      return writeServiceJson(response, 200, await getAdminArtwork(id), correlationId);
    } catch {
      return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Artwork not found", correlationId, retryable: false });
    }
  },
  "GET /v1/admin/artists": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AdminArtistsQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, await getAdminArtists(parsed.data), correlationId);
  },
  "GET /v1/admin/notifications": async ({ response, correlationId }) => {
    const items = await listNotifications();
    return writeServiceJson(response, 200, { items }, correlationId);
  },
  "POST /v1/admin/notifications": async ({ request, response, correlationId }) => {
    const parsed = parseBody(AdminNotificationCreateSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    await insertNotification(parsed.data);
    return writeServiceJson(response, 201, { ok: true }, correlationId);
  },
  "POST /v1/admin/notifications/read-all": async ({ response, correlationId }) => {
    await markAllNotificationsRead();
    return writeServiceJson(response, 200, { ok: true }, correlationId);
  },
  "POST /v1/admin/notifications/:id/read": async ({ url, response, correlationId }) => {
    await markNotificationRead(url.pathname.split("/")[4] ?? "");
    return writeServiceJson(response, 200, { ok: true }, correlationId);
  },
};

async function ready() {
  const database = (await ping()) ? ("ok" as const) : ("unavailable" as const);
  return { status: database, dependencies: { database } };
}

createServiceServer({ name: "admin", version: "v1", port: getPort("ADMIN_PORT", 4108), health, ready, routes, internalToken: process.env.ATELIER_INTERNAL_SERVICE_TOKEN }).listen(getPort("ADMIN_PORT", 4108));

/**
 * Admin never re-publishes under any of these types after applying them (no
 * writeOutboxEvent call here), so unlike the earlier G-22 path there is no
 * risk of this consumer feeding its own queue.
 *
 * Dispatches on `event.type` first, not payload-shape matching: confirmed
 * live that PaymentSucceeded's payload (orderId/buyerId/artworkId/amount/
 * currency/paymentId) is a strict superset of OrderCreated's fields, so
 * `OrderCreatedPayloadSchema.safeParse` on a PaymentSucceeded payload
 * returns success too (Zod object schemas accept extra keys by default) —
 * every real payment was silently mis-routed to the OrderCreated branch
 * before this was caught (order_feed stuck at "pending" despite a
 * genuinely paid order).
 */
async function handleAdminEvent(event: ConsumedEvent, client: PoolClient): Promise<void> {
  if (event.type === "ExhibitionFilled") {
    const data = event.payload as { exhibitionId: string; title: string; hostId?: string };
    if (data.hostId) return; // a private room: its host is told instead, not the admins
    await insertNotification({ type: "ExhibitionFilled", title: "Exhibition đã đầy", body: `${data.title}: tất cả vị trí đã có tranh, vui lòng rà soát.`, link: "/admin/exhibitions" }, client);
    return;
  }
  if (event.type === "OrderCreated") {
    const created = OrderCreatedPayloadSchema.safeParse(event.payload);
    if (created.success) await upsertOrderFeedCreated(created.data, client);
    return;
  }
  if (event.type === "PaymentSucceeded") {
    const paid = PaymentSucceededPayloadSchema.safeParse(event.payload);
    if (paid.success) {
      await markOrderFeedPaid(paid.data, client);
      // A bad currency code must never stop the order feed from updating (the event would retry forever): fall back to plain text.
      let amount = `${paid.data.amount} ${paid.data.currency}`;
      try { amount = new Intl.NumberFormat("en-US", { style: "currency", currency: paid.data.currency }).format(paid.data.amount); } catch { /* keep the plain text */ }
      await insertNotification({ type: "OrderPaid", title: "New order paid", body: `${amount} · order ${paid.data.orderId.slice(0, 8)}`, link: "/admin/orders" }, client);
    }
    return;
  }
  if (event.type === "OrderShipped") {
    const shipped = OrderShippedPayloadSchema.safeParse(event.payload);
    if (shipped.success) await markOrderFeedShipped(shipped.data, client);
    return;
  }
  if (event.type === "OrderCompleted") {
    const completed = OrderCompletedPayloadSchema.safeParse(event.payload);
    if (completed.success) await markOrderFeedCompleted(completed.data, client);
    return;
  }
  if (event.type === "ReturnRequested") {
    const requested = ReturnRequestedPayloadSchema.safeParse(event.payload);
    if (requested.success) await openReturnComplaint(requested.data, client);
    return;
  }
  if (event.type === "PaymentFailed") {
    const failed = PaymentFailedPayloadSchema.safeParse(event.payload);
    if (failed.success) await markOrderFeedFailed(failed.data, client);
    return;
  }
  // Notification feed (header bell) — Artist & Artwork is the producer for
  // both; a payload without a title/artistName (an older producer) is
  // dropped rather than shown with blank copy, since there's nothing
  // meaningful to notify with.
  if (event.type === "ArtworkPublished") {
    const published = ArtworkPublishedPayloadSchema.safeParse(event.payload);
    if (published.success && published.data.title && published.data.artistName) {
      await insertNotification({
        type: "ArtworkPublished",
        title: "New artwork submitted",
        body: `"${published.data.title}" by ${published.data.artistName}`,
        link: `/admin/artworks/pending?artwork=${published.data.artworkId}`,
      }, client);
    }
    return;
  }
  if (event.type === "ArtworkResubmitted") {
    const resubmitted = ArtworkResubmittedPayloadSchema.safeParse(event.payload);
    if (resubmitted.success) {
      const count = resubmitted.data.changedFieldsCount;
      const changeNote = count ? ` · ${count} change${count === 1 ? "" : "s"}` : "";
      await insertNotification({
        type: "ArtworkResubmitted",
        title: "Artwork resubmitted for review",
        body: `"${resubmitted.data.title}" by ${resubmitted.data.artistName}${changeNote}`,
        link: `/admin/artworks/pending?artwork=${resubmitted.data.artworkId}`,
      }, client);
    }
  }
}

if (process.env.EVENT_BROKER_URL) {
  consumeEvents({
    brokerUrl: process.env.EVENT_BROKER_URL,
    exchange: process.env.EVENT_EXCHANGE ?? "atelier.events.v1",
    queue: "atelier.admin.v1",
    routingKeys: ["order.created", "payment.succeeded", "payment.failed", "order.shipped", "order.completed", "return.requested", "artwork.published", "artwork.resubmitted", "exhibition.filled"],
    dedupSchema: "admin",
    handler: handleAdminEvent,
  }).catch(() => undefined);
}
