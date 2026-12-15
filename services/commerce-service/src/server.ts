import type { Order } from "@atelier/contracts";
import { MomoIpnRelaySchema, SepayWebhookRelaySchema } from "@atelier/contracts";
import type { ServerResponse } from "node:http";
import { traced } from "@atelier/config/telemetry";
import { createHash } from "node:crypto";
import { createServiceServer, getPort, readJson, writeServiceError, writeServiceJson, type ServiceRouteHandler } from "@atelier/config/http";
import { createLogger } from "@atelier/config/logger";
import { AccountUserIdsQuerySchema, OrderReturnRequestSchema, ReturnDecisionRequestSchema, AdminOrdersQuerySchema, OrderAddressUpdateRequestSchema, MAX_ANALYTICS_RANGE_DAYS, isRangeWithinDays, RevenueTrendQuerySchema, TopSellersQuerySchema, ArtistEarningsQuerySchema, ArtistTopArtworksQuerySchema, CartAddRequestSchema, CheckoutCancelRequestSchema, CheckoutConfirmRequestSchema, CheckoutRequestSchema, ConfirmReceivedRequestSchema, OrderReviewRequestSchema, ShipOrderRequestSchema, ShippingQuoteRequestSchema, StripeWebhookRelaySchema, parseBody, type Artwork } from "@atelier/contracts";
import { runOutboxPublisher } from "@atelier/events";
import { verifyActor, type Actor } from "@atelier/config/principal";
import { ping, transaction, type PoolClient } from "@atelier/persistence";
import { findInventoryReconciliationSessions, reconcileCheckoutInventory } from "./application/inventory-reconciliation.ts";
import { artworkLookupPaths } from "./application/artwork-source.ts";
import { resolveCartArtworks } from "./application/checkout-cart.ts";
import { cartRefusal } from "./domain/cart-rules.ts";
import { interpretReservationResponse, type ReservationResponseResult } from "./application/reservation-response.ts";
import { sweepAbandonedCheckouts } from "./application/abandoned-checkouts.ts";
import { health } from "./health.ts";
import { addCartItem, listCart, removeCartItem, restoreCartFromOrders } from "./infrastructure/cart-repository.ts";
import { findStaleOpenCheckoutSessions, confirmCheckoutSession, findOpenCheckoutSessionByOrder, findOpenCheckoutSessionForBuyer, findPendingOrderArtworkIds, getCheckoutSession, getIdempotencyRecord, handleChargeRefunded, handlePaymentFailed, persistPendingCheckout, recordPaymentEvent, saveCheckoutSession, saveIdempotencyRecord } from "./infrastructure/commerce-repository.ts";
import { CHECKOUT_WINDOW_MINUTES, getBuyerStats, getArtistEarnings, getArtistTopSellingArtworks, getArtworkOrderUsage, getCommerceStats, getRevenueTrend, getTopSellingArtworks, listAllOrdersForAdmin, listOrders, listOrdersByIds } from "./infrastructure/order-repository.ts";
import { cancelOrderAsAdmin, deleteOrderAsAdmin, updateOrderAddress, type AdminOrderResult } from "./infrastructure/order-admin-repository.ts";
import { applyReturnDecision, autoCompleteShippedOrders, confirmReceived, getOrderTrackingStatus, listArtistOrders, requestReturn, saveReview, shipOrder } from "./infrastructure/order-actions-repository.ts";
import { sweepShippedOrders } from "./application/order-completion.ts";
import { parseAutoCompleteHours, type ReturnRefusal } from "./domain/order-completion.ts";
import { closeCheckoutSession, createCheckoutSession, retrieveCheckoutSession, retrievePaymentIntent } from "./infrastructure/stripe-client.ts";
import { getArtistOrigin } from "./infrastructure/shipping-repository.ts";
import { resolveShippingRate } from "./domain/shipping-rate.ts";
import { planPayment } from "./application/checkout-provider.ts";
import { isStripeSession, newBankCode, toVnd } from "./domain/vnd.ts";
import { createMomoPayment } from "./infrastructure/momo-client.ts";
import { buildVietQrUrl } from "./infrastructure/sepay.ts";
import { bankSessionView } from "./application/bank-session.ts";
import { cancelDemoPayment, confirmDemoPayment, demoPayment } from "./application/demo-pay.ts";
import { handleMomoIpn, handleSepayWebhook, type WebhookDeps, type WebhookResult } from "./application/payment-webhooks.ts";
import { MomoUnavailableError, momoConfig, momoIpnUrl } from "./infrastructure/momo-client.ts";

/**
 * MoMo / bank transfer / COD checkout, after the orders exist. Records a provider-prefixed checkout session and returns where the buyer
 * goes next. COD is confirmed right here (order paid, payment left pending until delivery); MoMo and bank are confirmed later by webhook.
 */
async function startNonStripePayment(input: {
  plan: ReturnType<typeof planPayment>;
  orders: Order[];
  buyerId: string;
  reservationIds: string[];
  gatewayUrl: string;
  correlationId: string;
  client: PoolClient;
}): Promise<{ key: string; checkoutUrl: string }> {
  const { plan, orders, buyerId, reservationIds, gatewayUrl, correlationId, client } = input;
  const orderIds = orders.map((order) => order.id);
  const amountVnd = orders.reduce((sum, order) => sum + toVnd(order.totalAmount, order.currency), 0);
  if (plan.provider === "momo") {
    const key = `${plan.prefix}${orders[0].id}`;
    const { payUrl } = await createMomoPayment({ orderId: key, amountVnd, orderInfo: "Atelier order", redirectUrl: `${gatewayUrl}/checkout/success?session_id=${key}`, ipnUrl: momoIpnUrl(gatewayUrl), expireMinutes: CHECKOUT_WINDOW_MINUTES });
    await saveCheckoutSession({ stripeSessionId: key, buyerId, orderIds, reservationIds, provider: "momo", paymentUrl: payUrl, amountVnd }, client);
    return { key, checkoutUrl: payUrl };
  }
  if (plan.provider === "sepay") {
    const account = process.env.SEPAY_ACCOUNT_NUMBER;
    const bank = process.env.SEPAY_BANK;
    if (!account || !bank) throw new Error("Bank transfer is not configured (SEPAY_ACCOUNT_NUMBER, SEPAY_BANK)");
    const code = newBankCode();
    const key = `${plan.prefix}${code}`;
    const paymentUrl = `${gatewayUrl}/checkout/bank?session_id=${key}`;
    await saveCheckoutSession({ stripeSessionId: key, buyerId, orderIds, reservationIds, provider: "sepay", paymentUrl, amountVnd }, client);
    return { key, checkoutUrl: paymentUrl };
  }
  const key = `${plan.prefix}${crypto.randomUUID()}`;
  await saveCheckoutSession({ stripeSessionId: key, buyerId, orderIds, reservationIds, provider: "cod", amountVnd }, client);
  await confirmCheckoutSession(key, correlationId, client, { codPending: true });
  return { key, checkoutUrl: `${gatewayUrl}/orders?success=1` };
}

function webhookDeps(correlationId: string): WebhookDeps {
  return {
    tx: (fn) => transaction((client) => fn(client)),
    recordEvent: (id, type, payload, client) => recordPaymentEvent(id, type, payload, client as PoolClient),
    getSession: (key, client) => getCheckoutSession(key, client as PoolClient),
    totalVnd: async (orderIds, client) => (await listOrdersByIds(orderIds, client as PoolClient)).reduce((sum, order) => sum + toVnd(order.totalAmount, order.currency), 0),
    confirm: async (key, client) => Boolean(await confirmCheckoutSession(key, correlationId, client as PoolClient)),
    fail: (orderIds, client) => handlePaymentFailed(orderIds, correlationId, client as PoolClient),
    release: (ids) => releaseReservationsBestEffort(ids, correlationId),
    syncInventory: (key) => synchronizeInventory(key, correlationId),
    log: (level, message, meta) => logger[level](message, { correlationId, ...meta }),
  };
}

function writeWebhookResult(response: ServerResponse, result: WebhookResult, correlationId: string) {
  if (result.status === 200) return writeServiceJson(response, 200, result.body, correlationId);
  return writeServiceError(response, result.status, { code: result.status === 401 ? "UNAUTHORIZED" : "VALIDATION_ERROR", message: String(result.body.error), correlationId, retryable: false });
}

function artistArtworkHeaders(): Record<string, string> {
  return process.env.ATELIER_INTERNAL_SERVICE_TOKEN ? { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN } : {};
}

/** Only the cart's artworks, never the whole catalogue: one request per chunk of ids, in parallel. */
async function sourceArtworks(ids: string[], correlationId: string): Promise<Artwork[]> {
  const baseUrl = (process.env.ARTIST_ARTWORK_SERVICE_URL ?? "http://localhost:4103").replace(/\/$/, "");
  const fetchChunk = async (path: string): Promise<Artwork[]> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(`${baseUrl}${path}`, {
        headers: { ...artistArtworkHeaders(), "x-correlation-id": correlationId },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Artist artwork service returned ${response.status}`);
      const body: unknown = await response.json().catch(() => null);
      if (typeof body !== "object" || body === null || !("items" in body) || !Array.isArray(body.items)
        || !body.items.every((item) => typeof item === "object" && item !== null && "id" in item && typeof item.id === "string")) {
        throw new Error("Artist artwork service returned an invalid artwork list");
      }
      return body.items as Artwork[];
    } finally {
      clearTimeout(timeout);
    }
  };
  return (await Promise.all(artworkLookupPaths(ids).map(fetchChunk))).flat();
}

interface ShippingDestinationInput {
  name: string;
  street1: string;
  city: string;
  postalCode: string;
  country: string;
  phone?: string;
  state?: string;
}

/**
 * Shared by checkout (what actually gets charged) and the shipping/quote
 * route (what the buyer previews beforehand) so the two numbers can never
 * drift apart — both call resolveShippingRate() with the same inputs (which
 * itself tries a real Shippo rate before falling back to the placeholder
 * formula). One origin lookup per distinct artist, not per artwork.
 */
async function quoteShippingFees(items: Artwork[], destination: ShippingDestinationInput): Promise<Map<string, number>> {
  const originByArtist = new Map<string, Awaited<ReturnType<typeof getArtistOrigin>>>();
  const fees = new Map<string, number>();
  for (const item of items) {
    if (!originByArtist.has(item.artistId)) {
      originByArtist.set(item.artistId, await getArtistOrigin(item.artistId));
    }
    const origin = originByArtist.get(item.artistId)!;
    const rate = await resolveShippingRate(
      item,
      { name: origin.displayName ?? "Artist", postalCode: origin.postalCode, country: origin.country, phone: origin.phone, email: origin.email, state: origin.state },
      destination,
    );
    fees.set(item.id, rate.amount);
  }
  return fees;
}

/**
 * Atomic available -> reserved via the reservation contract
 * (MICROSERVICE_100_PLAN.md Phase 5), replacing the old
 * PATCH-availability-to-sold-with-manual-compensation step. Returns the
 * explicit inventory conflict if another checkout already reserved it, and a
 * dependency failure for transport, server, or contract errors.
 */
async function reserveArtworkRemote(artworkId: string, buyerId: string, correlationId: string): Promise<ReservationResponseResult> {
  const baseUrl = process.env.ARTIST_ARTWORK_SERVICE_URL ?? "http://localhost:4103";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/v1/artist-artwork/reservations`, {
      method: "POST",
      headers: { "content-type": "application/json", ...artistArtworkHeaders(), "x-correlation-id": correlationId },
      body: JSON.stringify({ artworkId, buyerId }),
      signal: controller.signal,
    });
    return await interpretReservationResponse(response);
  } catch {
    return { kind: "dependency-failure", status: 503, reason: "transport" };
  } finally {
    clearTimeout(timeout);
  }
}

async function commitReservationRemote(reservationId: string): Promise<boolean> {
  const baseUrl = process.env.ARTIST_ARTWORK_SERVICE_URL ?? "http://localhost:4103";
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/v1/artist-artwork/reservations/${encodeURIComponent(reservationId)}/commit`, {
    method: "POST", headers: artistArtworkHeaders(), signal: AbortSignal.timeout(3000),
  });
  return response.ok;
}

async function releaseReservationRemote(reservationId: string, correlationId?: string): Promise<void> {
  const baseUrl = process.env.ARTIST_ARTWORK_SERVICE_URL ?? "http://localhost:4103";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/v1/artist-artwork/reservations/${encodeURIComponent(reservationId)}/release`, {
      method: "POST",
      headers: { ...artistArtworkHeaders(), ...(correlationId ? { "x-correlation-id": correlationId } : {}) },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Artist artwork service failed to release reservation with status ${response.status}`);
  } finally {
    clearTimeout(timeout);
  }
}

function hashCheckoutRequest(buyerId: string, shippingAddress: unknown, method: string): string {
  return createHash("sha256").update(JSON.stringify({ buyerId, shippingAddress, method })).digest("hex");
}

const logger = createLogger("commerce");

async function synchronizeInventory(sessionId: string, correlationId: string): Promise<void> {
  const complete = await reconcileCheckoutInventory(sessionId, { commit: commitReservationRemote, release: id => releaseReservationRemote(id, correlationId) });
  if (!complete) logger.error("checkout inventory requires reconciliation", { correlationId, sessionId });
}

async function releaseReservationsBestEffort(reservationIds: string[], correlationId: string): Promise<void> {
  const results = await Promise.allSettled(reservationIds.map((id) => releaseReservationRemote(id, correlationId)));
  const failedReservationIds = results.flatMap((result, index) => result.status === "rejected" ? [reservationIds[index]] : []);
  if (failedReservationIds.length > 0) {
    logger.error("failed to release checkout reservations", { correlationId, reservationIds: failedReservationIds });
  }
}

/** 200 for a done admin order action, 404 for an unknown order, 409 (with the rule's code and reason) for a refusal. */
function orderActionResponse(response: ServerResponse, correlationId: string, result: AdminOrderResult) {
  if ("ok" in result) return writeServiceJson(response, 200, { ok: true }, correlationId);
  if (result.error === "NOT_FOUND") return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Order not found", correlationId, retryable: false });
  return writeServiceError(response, 409, { code: result.error.code, message: result.error.message, correlationId, retryable: false });
}

function authorizeWrite(context: Pick<Parameters<ServiceRouteHandler>[0], "request" | "response" | "correlationId">, role: Actor["role"], ownerId?: string): Actor | null {
  const actor = verifyActor(context.request.headers["x-actor"]?.toString());
  const status = !actor ? 401 : actor.role !== role || (ownerId !== undefined && ownerId !== (role === "artist" ? actor.artistId : actor.id)) ? 403 : 0;
  if (status) {
    writeServiceError(context.response, status, { code: status === 401 ? "UNAUTHORIZED" : "FORBIDDEN", message: "A matching signed caller is required", correlationId: context.correlationId, retryable: false });
    return null;
  }
  return actor;
}

const RETURN_REFUSAL_MESSAGE: Record<ReturnRefusal, string> = {
  NOT_YET_SHIPPED: "A return can be requested once the order has shipped",
  WINDOW_CLOSED: "The 7-day window for returning this order has closed",
  ALREADY_REQUESTED: "A return has already been requested for this order",
};

export const routes: Record<string, ServiceRouteHandler> = {
  "GET /v1/commerce/cart": async ({ url, response, correlationId }) => {
    const buyerId = url.searchParams.get("buyerId");
    if (!buyerId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "buyerId is required", correlationId, field: "buyerId", retryable: false });
    const artworkIds = await listCart(buyerId);
    return writeServiceJson(response, 200, { artworkIds }, correlationId);
  },
  "POST /v1/commerce/cart": async ({ request, response, correlationId }) => {
    const parsed = parseBody(CartAddRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    if (!authorizeWrite({ request, response, correlationId }, "buyer", parsed.data.buyerId)) return;
    let source: Artwork[];
    try {
      source = await sourceArtworks([parsed.data.artworkId], correlationId);
    } catch (error) {
      logger.error("artwork lookup failed while adding to cart", { correlationId, error });
      return writeServiceError(response, 503, { code: "DEPENDENCY_UNAVAILABLE", message: "Artwork availability could not be confirmed. Please try again.", correlationId, retryable: true });
    }
    const refusal = cartRefusal(source.find((artwork) => artwork.id === parsed.data.artworkId));
    if (refusal) return writeServiceError(response, 409, { code: "CONFLICT", message: refusal, correlationId, retryable: false });
    return writeServiceJson(response, 201, { artworkIds: await addCartItem(parsed.data.buyerId, parsed.data.artworkId) }, correlationId);
  },
  "DELETE /v1/commerce/cart/:artworkId": async ({ request, url, response, correlationId }) => {
    const buyerId = url.searchParams.get("buyerId");
    const artworkId = url.pathname.split("/").pop();
    if (!buyerId || !artworkId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "buyerId and artworkId are required", correlationId, retryable: false });
    if (!authorizeWrite({ request, response, correlationId }, "buyer", buyerId)) return;
    return writeServiceJson(response, 200, { artworkIds: await removeCartItem(buyerId, artworkId) }, correlationId);
  },
  "POST /v1/commerce/checkout": async ({ request, response, correlationId }) => {
    const parsed = parseBody(CheckoutRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    if (!authorizeWrite({ request, response, correlationId }, "buyer", parsed.data.buyerId)) return;
    const { buyerId } = parsed.data;

    const idempotencyKey = request.headers["idempotency-key"]?.toString() ?? correlationId;
    const reservations: { artworkId: string; reservationId: string }[] = [];
    let createdStripeSessionId: string | undefined;
    let codSessionKey: string | undefined;
    const checkoutResult = await transaction(async (checkoutClient) => {
      await checkoutClient.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [`${buyerId}:${idempotencyKey}`]);
      const requestHash = hashCheckoutRequest(buyerId, parsed.data.shippingAddress, parsed.data.method);
      const existing = await getIdempotencyRecord(buyerId, idempotencyKey, checkoutClient);
      if (existing) {
        if (existing.requestHash !== requestHash) {
          return writeServiceError(response, 409, { code: "IDEMPOTENCY_KEY_REUSED", message: "This idempotency key was already used for a different request", correlationId, retryable: false });
        }
        // Same key, same request: return the original result instead of re-running checkout.
        const session = existing.orderIds[0] ? await findOpenCheckoutSessionByOrder(existing.orderIds[0], buyerId, checkoutClient) : null;
        const checkoutUrl = session ? (isStripeSession(session.stripeSessionId) ? (await retrieveCheckoutSession(session.stripeSessionId)).url : session.paymentUrl ?? undefined) : undefined;
        return writeServiceJson(response, 200, { orders: await listOrdersByIds(existing.orderIds, checkoutClient), checkoutUrl }, correlationId);
      }

      const artworkIds = await listCart(buyerId, checkoutClient);
      let source: Artwork[];
      try {
        source = await sourceArtworks(artworkIds, correlationId);
      } catch (error) {
        logger.error("artwork availability lookup failed during checkout", { correlationId, error });
        return writeServiceError(response, 503, {
          code: "DEPENDENCY_UNAVAILABLE",
          message: "Artwork availability could not be confirmed. Please try again.",
          correlationId,
          retryable: true,
        });
      }
      const resolvedCart = resolveCartArtworks(artworkIds, source);
      if (resolvedCart.missingArtworkIds.length > 0) {
        // Gateway cart reads hide 404 artworks; remove their stale Commerce cart references.
        await Promise.all(resolvedCart.missingArtworkIds.map((id) => removeCartItem(buyerId, id, checkoutClient)));
      }
      const items = resolvedCart.items;
      if (items.length === 0) {
        return writeServiceError(response, 409, { code: "CONFLICT", message: "Your cart changed. Please review it and try again.", correlationId, retryable: false });
      }
      if (items.some((item) => item.verificationStatus !== "verified")) {
        return writeServiceError(response, 409, { code: "CONFLICT", message: "One or more artworks are not verified for purchase", correlationId, retryable: false });
      }
      if (items.some((item) => item.availability !== "available")) return writeServiceError(response, 409, { code: "CONFLICT", message: "Artwork is no longer available", correlationId, retryable: false });

      const alreadyPendingArtworkIds = await findPendingOrderArtworkIds(buyerId, items.map((item) => item.id), checkoutClient);
      if (alreadyPendingArtworkIds.length > 0) {
        const titles = items.filter((item) => alreadyPendingArtworkIds.includes(item.id)).map((item) => item.title).join(", ");
        return writeServiceError(response, 409, { code: "CONFLICT", message: `You already have a pending order for: ${titles}. Continue that checkout from your Orders page instead of starting a new one.`, correlationId, retryable: false });
      }

      for (const item of items) {
        const reservation = await reserveArtworkRemote(item.id, buyerId, correlationId);
        if (reservation.kind !== "reserved") {
          await releaseReservationsBestEffort(reservations.map((r) => r.reservationId), correlationId);
          if (reservation.kind === "unavailable") {
            return writeServiceError(response, 409, { code: "CONFLICT", message: "Artwork is no longer available", correlationId, retryable: false });
          }
          logger.error("artwork reservation dependency failed", {
            correlationId,
            artworkId: item.id,
            reason: reservation.reason,
            upstreamStatus: reservation.status,
          });
          return writeServiceError(response, 503, {
            code: "DEPENDENCY_UNAVAILABLE",
            message: "Artwork availability could not be confirmed. Please try again.",
            correlationId,
            retryable: true,
          });
        }
        reservations.push({ artworkId: item.id, reservationId: reservation.reservationId });
      }

      const shippingFees = await quoteShippingFees(items, {
        name: parsed.data.shippingAddress.fullName,
        street1: parsed.data.shippingAddress.address,
        city: parsed.data.shippingAddress.city,
        postalCode: parsed.data.shippingAddress.postalCode,
        country: parsed.data.shippingAddress.country,
        phone: parsed.data.shippingAddress.phone,
        state: parsed.data.shippingAddress.state,
      });
      const totalAmountFor = (item: Artwork) => item.price + (shippingFees.get(item.id) ?? 0);
      const client = checkoutClient;
      const orders = await persistPendingCheckout({ buyerId, items: items.map((item) => ({ artworkId: item.id, editionType: item.editionType, totalAmount: totalAmountFor(item), currency: item.currency, title: item.title, listPrice: item.originalPrice, discountPercent: item.discountPercent })), shippingAddress: parsed.data.shippingAddress, method: parsed.data.method, idempotencyKey, provider: planPayment(parsed.data.method).provider }, correlationId, client);
      const gatewayUrl = (process.env.WEB_GATEWAY_URL ?? "http://localhost:3000").replace(/\/$/, "");
      const plan = planPayment(parsed.data.method);
      if (plan.provider !== "stripe") {
        const sessionKey = await startNonStripePayment({ plan, orders, buyerId, reservationIds: reservations.map((r) => r.reservationId), gatewayUrl, correlationId, client });
        await saveIdempotencyRecord(buyerId, idempotencyKey, requestHash, orders.map((order) => order.id), client);
        if (plan.provider === "cod") codSessionKey = sessionKey.key;
        return { orders, checkoutUrl: sessionKey.checkoutUrl };
      }
      const session = await traced("stripe.checkout", () => createCheckoutSession({
        buyerId,
        orderIds: orders.map((order) => order.id),
        items: items.map((item) => ({ artworkId: item.id, title: item.title, amount: totalAmountFor(item), currency: item.currency })),
        successUrl: `${gatewayUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${gatewayUrl}/checkout?cancelled=1&session_id={CHECKOUT_SESSION_ID}`,
      }));
      createdStripeSessionId = session.id;
      await saveCheckoutSession({ stripeSessionId: session.id, buyerId, orderIds: orders.map((order) => order.id), reservationIds: reservations.map((r) => r.reservationId) }, client);
      await saveIdempotencyRecord(buyerId, idempotencyKey, requestHash, orders.map((order) => order.id), client);
      return { orders, checkoutUrl: session.url };
    }).catch(async (error) => {
      await releaseReservationsBestEffort(reservations.map((r) => r.reservationId), correlationId);
      if (createdStripeSessionId) logger.error("checkout provider session requires reconciliation", { correlationId, buyerId, sessionId: createdStripeSessionId });
      if (error instanceof MomoUnavailableError) {
        logger.error("MoMo unavailable during checkout", { correlationId, error: error.message });
        // 4xx on purpose: the gateway shows 4xx messages to the buyer but hides 5xx ones behind a generic line.
        writeServiceError(response, 424, { code: "DEPENDENCY_UNAVAILABLE", message: "MoMo can't be reached right now. Please choose another payment method (bank transfer, COD or card).", correlationId, retryable: true });
        return undefined;
      }
      throw error;
    });
    if (checkoutResult && codSessionKey) await synchronizeInventory(codSessionKey, correlationId);
    if (checkoutResult) return writeServiceJson(response, 201, checkoutResult, correlationId);
  },
  /** What the bank-transfer page shows. Everything comes from the stored session, never from the URL, and only its own buyer may read it. */
  "GET /v1/commerce/checkout/bank-session": async ({ request, url, response, correlationId }) => {
    const actor = authorizeWrite({ request, response, correlationId }, "buyer");
    if (!actor) return;
    const sessionId = url.searchParams.get("sessionId") ?? "";
    const session = sessionId.startsWith("bank_") ? await getCheckoutSession(sessionId) : null;
    if (!session || session.buyerId !== actor.id) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Unknown bank transfer session", correlationId, retryable: false });
    const view = bankSessionView({ key: sessionId, status: session.status, amountVnd: session.amountVnd, createdAt: session.createdAt, windowMinutes: CHECKOUT_WINDOW_MINUTES, account: process.env.SEPAY_ACCOUNT_NUMBER, bank: process.env.SEPAY_BANK, demoBaseUrl: process.env.DEMO_PAY_BASE_URL });
    if (!view) return writeServiceError(response, 503, { code: "DEPENDENCY_UNAVAILABLE", message: "Bank transfer is not configured", correlationId, retryable: false });
    return writeServiceJson(response, 200, view, correlationId);
  },
  "POST /v1/commerce/checkout/confirm": async ({ request, response, correlationId }) => {
    const parsed = parseBody(CheckoutConfirmRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const actor = authorizeWrite({ request, response, correlationId }, "buyer");
    if (!actor) return;
    const { sessionId } = parsed.data;

    const session = await getCheckoutSession(sessionId);
    if (!session) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Unknown checkout session", correlationId, retryable: false });
    if (session.buyerId !== actor.id) return writeServiceError(response, 403, { code: "FORBIDDEN", message: "Checkout belongs to another buyer", correlationId, retryable: false });
    if (session.status === "completed") {
      await synchronizeInventory(sessionId, correlationId);
      return writeServiceJson(response, 200, { orders: await listOrdersByIds(session.orderIds) }, correlationId);
    }

    // MoMo / bank transfer sessions are confirmed by the provider's webhook, never by asking Stripe.
    if (!isStripeSession(sessionId)) {
      return writeServiceError(response, 409, { code: "PAYMENT_NOT_COMPLETE", message: "The payment provider has not confirmed this payment yet", correlationId, retryable: true });
    }
    const stripeSession = await retrieveCheckoutSession(sessionId);
    if (stripeSession.payment_status !== "paid") {
      return writeServiceError(response, 409, { code: "PAYMENT_NOT_COMPLETE", message: "Stripe has not confirmed payment for this session yet", correlationId, retryable: true });
    }

    const confirmed = await confirmCheckoutSession(sessionId, correlationId);
    if (!confirmed) return writeServiceJson(response, 200, { orders: await listOrdersByIds(session.orderIds) }, correlationId);

    await synchronizeInventory(sessionId, correlationId);
    return writeServiceJson(response, 200, { orders: await listOrdersByIds(confirmed.orderIds) }, correlationId);
  },
  /**
   * The buyer chose to drop this payment and pick another method (the
   * bank-transfer page): the order is cancelled, the artwork released at once
   * and put back in the cart. Stripe's "Back" link does not come here, it only
   * pauses the order (see the checkout page).
   */
  "POST /v1/commerce/checkout/cancel": async ({ request, response, correlationId }) => {
    const parsed = parseBody(CheckoutCancelRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    if (!authorizeWrite({ request, response, correlationId }, "buyer", parsed.data.buyerId)) return;
    const { sessionId, buyerId } = parsed.data;

    const session = await findOpenCheckoutSessionForBuyer(sessionId, buyerId);
    if (!session) return writeServiceJson(response, 200, { cancelled: false }, correlationId);
    // End the Stripe session first, or a later payment on it would revive an order we already cancelled. If it turns out
    // to be paid (or Stripe cannot be asked) the orders stay and the sweeper settles them.
    if (isStripeSession(sessionId) && (await closeCheckoutSession(sessionId)) !== "closed") return writeServiceJson(response, 200, { cancelled: false }, correlationId);

    // Only the call that actually closes the session restores the cart, so a paid or expired one brings nothing back.
    const result = await transaction(async (client) => {
      const cancelled = await handlePaymentFailed(session.orderIds, correlationId, client);
      if (cancelled) await restoreCartFromOrders(session.orderIds, client);
      return cancelled;
    });
    if (result) await releaseReservationsBestEffort(result.reservationIds, correlationId);
    return writeServiceJson(response, 200, { cancelled: true }, correlationId);
  },
  "POST /v1/commerce/shipping/quote": async ({ request, response, correlationId }) => {
    const parsed = parseBody(ShippingQuoteRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const { artworkIds, buyerPostalCode, buyerCountry } = parsed.data;

    let source: Artwork[];
    try {
      source = await sourceArtworks(artworkIds, correlationId);
    } catch (error) {
      logger.error("artwork lookup failed during shipping quote", { correlationId, error });
      return writeServiceError(response, 503, { code: "DEPENDENCY_UNAVAILABLE", message: "Could not look up artwork details. Please try again.", correlationId, retryable: true });
    }
    const byId = new Map(source.map((artwork) => [artwork.id, artwork]));
    const items = artworkIds.map((id) => byId.get(id)).filter((item): item is Artwork => Boolean(item));
    if (items.length !== artworkIds.length) {
      return writeServiceError(response, 404, { code: "NOT_FOUND", message: "One or more artworks were not found", correlationId, retryable: false });
    }

    // No full address collected at preview time — postal code + country is
    // enough to drive a real rate lookup (see resolveShippingRate).
    const fees = await quoteShippingFees(items, { name: "Buyer", street1: "N/A", city: buyerPostalCode, postalCode: buyerPostalCode, country: buyerCountry });
    const quoteItems = items.map((item) => ({ artworkId: item.id, amount: fees.get(item.id) ?? 0, currency: item.currency, method: item.shippingMethod }));
    const totalAmount = Math.round(quoteItems.reduce((sum, entry) => sum + entry.amount, 0) * 100) / 100;
    return writeServiceJson(response, 200, { items: quoteItems, totalAmount, currency: items[0]?.currency ?? "USD" }, correlationId);
  },
  /**
   * Phase 6, G-04. The Gateway has already verified the Stripe signature
   * against the raw request body before relaying here — this route trusts
   * the internal token, not a second signature check. `recordPaymentEvent`
   * is the idempotency gate: a duplicate delivery (Stripe retries on any
   * non-2xx, and can also just double-send) returns 200 immediately without
   * re-running any side effect. Converges with the poll-confirm path
   * (`checkout/confirm` above) through the same `confirmCheckoutSession`
   * function and the same `status = 'open'` guard, so whichever path wins
   * the race, the other is a safe no-op.
   */
  "POST /v1/commerce/payments/webhook": async ({ request, response, correlationId }) => {
    const parsed = parseBody(StripeWebhookRelaySchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const { id: eventId, type: eventType, data } = parsed.data;

    const effects: (() => Promise<void>)[] = [];
    const isNew = await transaction(async (client) => {
      if (!await recordPaymentEvent(eventId, eventType, parsed.data, client)) return false;

      switch (eventType) {
        case "checkout.session.completed": {
          const sessionId = typeof data.object.id === "string" ? data.object.id : "";
          if (sessionId) {
            if (!await getCheckoutSession(sessionId, client)) throw new Error("Checkout session is not yet persisted");
            await confirmCheckoutSession(sessionId, correlationId, client);
          }
          break;
        }
        case "payment_intent.payment_failed": {
          const metadata = data.object.metadata as { orderIds?: string } | undefined;
          const orderIds: string[] = metadata?.orderIds ? JSON.parse(metadata.orderIds) : [];
          const result = await handlePaymentFailed(orderIds, correlationId, client);
          if (result) effects.push(() => releaseReservationsBestEffort(result.reservationIds, correlationId));
          break;
        }
        case "checkout.session.expired": {
          // A buyer who never attempts a card charge gets no
          // payment_intent.payment_failed — Stripe just expires the Checkout
          // Session (24h by default) and sends this instead. Without handling
          // it, the order/payment/reservation stay "pending"/"open" forever,
          // which is exactly the stuck-order gap noted in stripe-integration.md.
          // orderIds live on the PaymentIntent's metadata, not the Session's
          // (see createCheckoutSession), so look the session up by id instead.
          const sessionId = typeof data.object.id === "string" ? data.object.id : "";
          const session = sessionId ? await getCheckoutSession(sessionId, client) : null;
          if (session && session.status === "open") {
            const result = await handlePaymentFailed(session.orderIds, correlationId, client);
            if (result) effects.push(() => releaseReservationsBestEffort(result.reservationIds, correlationId));
          }
          break;
        }
        case "charge.refunded": {
          const paymentIntentId = typeof data.object.payment_intent === "string" ? data.object.payment_intent : "";
          if (paymentIntentId) {
            const paymentIntent = await retrievePaymentIntent(paymentIntentId);
            const orderIds: string[] = paymentIntent?.metadata?.orderIds ? JSON.parse(paymentIntent.metadata.orderIds) : [];
            await handleChargeRefunded(orderIds, client);
          }
          break;
        }
        default:
          // Recorded in payment_events above; no state transition defined for this type.
          break;
      }
      return true;
    });
    if (eventType === "checkout.session.completed" && typeof data.object.id === "string") effects.push(() => synchronizeInventory(data.object.id as string, correlationId));
    await Promise.all(effects.map(effect => effect()));
    return writeServiceJson(response, 200, { received: true, ...(!isNew ? { duplicate: true } : {}) }, correlationId);
  },
  "POST /v1/commerce/payments/momo-ipn": async ({ request, response, correlationId }) => {
    const parsed = parseBody(MomoIpnRelaySchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const { secretKey, accessKey } = momoConfig();
    return writeWebhookResult(response, await handleMomoIpn(parsed.data, webhookDeps(correlationId), { secretKey, accessKey }), correlationId);
  },
  // DEMO ONLY: both answer 404 unless DEMO_PAY_BASE_URL is set.
  "GET /v1/commerce/payments/demo": async ({ url, response, correlationId }) => {
    const payment = process.env.DEMO_PAY_BASE_URL ? await demoPayment(url.searchParams.get("code") ?? "", webhookDeps(correlationId)) : null;
    if (!payment) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Unknown demo payment", correlationId, retryable: false });
    return writeServiceJson(response, 200, payment, correlationId);
  },
  "POST /v1/commerce/payments/demo": async ({ request, response, correlationId }) => {
    if (!process.env.DEMO_PAY_BASE_URL) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Unknown demo payment", correlationId, retryable: false });
    const body = await readJson(request) as { code?: unknown; action?: unknown } | null;
    const run = body?.action === "cancel" ? cancelDemoPayment : confirmDemoPayment;
    return writeWebhookResult(response, await run(typeof body?.code === "string" ? body.code : "", webhookDeps(correlationId)), correlationId);
  },
  "POST /v1/commerce/payments/sepay-webhook": async ({ request, response, correlationId }) => {
    const parsed = parseBody(SepayWebhookRelaySchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const apiKey = process.env.SEPAY_WEBHOOK_API_KEY ?? "";
    return writeWebhookResult(response, await handleSepayWebhook(parsed.data, webhookDeps(correlationId), { apiKey }), correlationId);
  },
  "GET /v1/commerce/stats": async ({ url, response, correlationId }) => writeServiceJson(response, 200, await getCommerceStats({ outcomes: url.searchParams.get("outcomes") === "1" }), correlationId),
  "GET /v1/commerce/orders": async ({ url, response, correlationId }) => {
    const buyerId = url.searchParams.get("buyerId");
    if (!buyerId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "buyerId is required", correlationId, field: "buyerId", retryable: false });
    const items = await listOrders(buyerId);
    return writeServiceJson(response, 200, { items, total: items.length }, correlationId);
  },
  "GET /v1/commerce/artist-orders": async ({ url, response, correlationId }) => {
    const artistId = url.searchParams.get("artistId");
    if (!artistId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "artistId is required", correlationId, field: "artistId", retryable: false });
    const rawFilter = url.searchParams.get("paymentFilter");
    const paymentFilter = rawFilter === "received" || rawFilter === "pendingPayment" || rawFilter === "refunded" ? rawFilter : undefined;
    const items = await listArtistOrders(artistId, paymentFilter, correlationId);
    return writeServiceJson(response, 200, { items, total: items.length }, correlationId);
  },
  "GET /v1/commerce/revenue-trend": async ({ url, response, correlationId }) => {
    const parsed = parseBody(RevenueTrendQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    if (!isRangeWithinDays(parsed.data.from, parsed.data.to, MAX_ANALYTICS_RANGE_DAYS)) {
      return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: `from must be on or before to, within ${MAX_ANALYTICS_RANGE_DAYS} days`, correlationId, field: "from", retryable: false });
    }
    return writeServiceJson(response, 200, { series: await getRevenueTrend(parsed.data) }, correlationId);
  },
  "GET /v1/commerce/top-sellers": async ({ url, response, correlationId }) => {
    const parsed = parseBody(TopSellersQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    if (!isRangeWithinDays(parsed.data.from, parsed.data.to, MAX_ANALYTICS_RANGE_DAYS)) {
      return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: `from must be on or before to, within ${MAX_ANALYTICS_RANGE_DAYS} days`, correlationId, field: "from", retryable: false });
    }
    return writeServiceJson(response, 200, { items: await getTopSellingArtworks(parsed.data) }, correlationId);
  },
  "GET /v1/commerce/artist-earnings": async ({ url, response, correlationId }) => {
    const artistId = url.searchParams.get("artistId");
    if (!artistId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "artistId is required", correlationId, field: "artistId", retryable: false });
    const parsed = parseBody(ArtistEarningsQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const to = parsed.data.to ? new Date(`${parsed.data.to}T00:00:00.000Z`) : new Date();
    // Trailing 90-day default window when the caller doesn't specify one.
    const from = parsed.data.from
      ? new Date(`${parsed.data.from}T00:00:00.000Z`)
      : new Date(to.getTime() - 90 * 24 * 60 * 60 * 1000);
    if (!isRangeWithinDays(from.toISOString(), to.toISOString(), MAX_ANALYTICS_RANGE_DAYS)) {
      return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: `from must be on or before to, within ${MAX_ANALYTICS_RANGE_DAYS} days`, correlationId, field: "from", retryable: false });
    }
    const earnings = await getArtistEarnings(artistId, { period: parsed.data.period, from: from.toISOString(), to: to.toISOString() });
    return writeServiceJson(response, 200, earnings, correlationId);
  },
  "GET /v1/commerce/artist-top-artworks": async ({ url, response, correlationId }) => {
    const artistId = url.searchParams.get("artistId");
    if (!artistId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "artistId is required", correlationId, field: "artistId", retryable: false });
    const parsed = parseBody(ArtistTopArtworksQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const to = parsed.data.to ? new Date(`${parsed.data.to}T00:00:00.000Z`) : new Date();
    const from = parsed.data.from
      ? new Date(`${parsed.data.from}T00:00:00.000Z`)
      : new Date(to.getTime() - 90 * 24 * 60 * 60 * 1000);
    const items = await getArtistTopSellingArtworks(artistId, { from: from.toISOString(), to: to.toISOString(), limit: parsed.data.limit });
    return writeServiceJson(response, 200, { items, total: items.length }, correlationId);
  },
  "GET /v1/commerce/orders/buyer-stats": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AccountUserIdsQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, { items: await getBuyerStats(parsed.data.ids) }, correlationId);
  },
  "DELETE /v1/commerce/orders/:id": async ({ url, response, correlationId }) => orderActionResponse(response, correlationId, await deleteOrderAsAdmin(url.pathname.split("/")[4] ?? "")),
  "POST /v1/commerce/orders/:id/admin-cancel": async ({ url, response, correlationId }) => orderActionResponse(response, correlationId, await cancelOrderAsAdmin(url.pathname.split("/")[4] ?? "", correlationId)),
  "PATCH /v1/commerce/orders/:id/shipping-address": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(OrderAddressUpdateRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return orderActionResponse(response, correlationId, await updateOrderAddress(url.pathname.split("/")[4] ?? "", parsed.data.shippingAddress));
  },
  "GET /v1/commerce/orders/:id": async ({ url, response, correlationId }) => {
    const [order] = await listOrdersByIds([url.pathname.split("/")[4] ?? ""]);
    return order ? writeServiceJson(response, 200, order, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Order not found", correlationId, retryable: false });
  },
  "GET /v1/commerce/artworks/:id/order-usage": async ({ url, response, correlationId }) => {
    return writeServiceJson(response, 200, await getArtworkOrderUsage(url.pathname.split("/")[4] ?? ""), correlationId);
  },
  "GET /v1/commerce/orders/admin": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AdminOrdersQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const result = await listAllOrdersForAdmin(parsed.data);
    return writeServiceJson(response, 200, result, correlationId);
  },
  /**
   * A buyer who abandoned Stripe's hosted page mid-checkout had no way
   * back to it - the order just sat "pending" with no action available on
   * /orders until checkout.session.expired eventually cancelled it. This
   * re-fetches the still-open Stripe session's hosted URL so they can
   * resume paying for the exact same order/reservation within the 30-minute
   * Stripe session window (see CHECKOUT_SESSION_LIFETIME_SECONDS).
   */
  "GET /v1/commerce/orders/:id/resume-checkout": async ({ url, response, correlationId }) => {
    const orderId = url.pathname.split("/")[4] ?? "";
    const buyerId = url.searchParams.get("buyerId");
    if (!buyerId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "buyerId is required", correlationId, field: "buyerId", retryable: false });
    const session = await findOpenCheckoutSessionByOrder(orderId, buyerId);
    if (!session) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "No resumable checkout for this order", correlationId, retryable: false });
    if (!isStripeSession(session.stripeSessionId)) {
      if (!session.paymentUrl) return writeServiceError(response, 409, { code: "CONFLICT", message: "This checkout link has expired. Please check out again.", correlationId, retryable: false });
      return writeServiceJson(response, 200, { checkoutUrl: session.paymentUrl }, correlationId);
    }
    const stripeSession = await retrieveCheckoutSession(session.stripeSessionId);
    if (stripeSession.status !== "open" || !stripeSession.url) {
      return writeServiceError(response, 409, { code: "CONFLICT", message: "This checkout link has expired. Please check out again.", correlationId, retryable: false });
    }
    return writeServiceJson(response, 200, { checkoutUrl: stripeSession.url }, correlationId);
  },
  "POST /v1/commerce/orders/:id/ship": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(ShipOrderRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    if (!authorizeWrite({ request, response, correlationId }, "artist", parsed.data.artistId)) return;
    const orderId = url.pathname.split("/")[4] ?? "";
    const shipment = await shipOrder(orderId, parsed.data.artistId, correlationId);
    return shipment ? writeServiceJson(response, 200, shipment, correlationId) : writeServiceError(response, 403, { code: "FORBIDDEN", message: "This order does not belong to the artist", correlationId, retryable: false });
  },
  "GET /v1/commerce/orders/:id/tracking": async ({ url, response, correlationId }) => {
    const orderId = url.pathname.split("/")[4] ?? "";
    const buyerId = url.searchParams.get("buyerId") ?? undefined;
    const artistId = url.searchParams.get("artistId") ?? undefined;
    const tracking = await getOrderTrackingStatus(orderId, { buyerId, artistId });
    return tracking
      ? writeServiceJson(response, 200, tracking, correlationId)
      : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Tracking status unavailable", correlationId, retryable: true });
  },
  "POST /v1/commerce/orders/:id/confirm-received": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(ConfirmReceivedRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    if (!authorizeWrite({ request, response, correlationId }, "buyer", parsed.data.buyerId)) return;
    const order = await confirmReceived(url.pathname.split("/")[4] ?? "", parsed.data.buyerId, correlationId);
    return order ? writeServiceJson(response, 200, order, correlationId) : writeServiceError(response, 409, { code: "CONFLICT", message: "Order must be shipped and belong to the buyer", correlationId, retryable: false });
  },
  "POST /v1/commerce/orders/:id/returns": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(OrderReturnRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    if (!authorizeWrite({ request, response, correlationId }, "buyer", parsed.data.buyerId)) return;
    const result = await requestReturn(url.pathname.split("/")[4] ?? "", parsed.data.buyerId, parsed.data.reason, correlationId);
    if ("order" in result) return writeServiceJson(response, 200, result.order, correlationId);
    return result.refusal === "NOT_FOUND"
      ? writeServiceError(response, 404, { code: "NOT_FOUND", message: "Order not found", correlationId, retryable: false })
      : writeServiceError(response, 409, { code: result.refusal, message: RETURN_REFUSAL_MESSAGE[result.refusal], correlationId, retryable: false });
  },
  "POST /v1/commerce/orders/:id/return-decision": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(ReturnDecisionRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const result = await applyReturnDecision(url.pathname.split("/")[4] ?? "", parsed.data.approved);
    if ("order" in result) return writeServiceJson(response, 200, result.order, correlationId);
    return writeServiceError(response, 409, {
      code: result.refusal === "NO_REQUEST" ? "NO_RETURN_REQUEST" : "RETURN_ALREADY_DECIDED",
      message: result.refusal === "NO_REQUEST" ? "No return is waiting for a decision" : "This return was already decided the other way",
      correlationId, retryable: false,
    });
  },
  "POST /v1/commerce/orders/:id/reviews": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(OrderReviewRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    if (!authorizeWrite({ request, response, correlationId }, "buyer", parsed.data.buyerId)) return;
    const review = await saveReview({ orderId: url.pathname.split("/")[4] ?? "", buyerId: parsed.data.buyerId, rating: parsed.data.rating, comment: parsed.data.comment });
    return review ? writeServiceJson(response, 200, review, correlationId) : writeServiceError(response, 409, { code: "CONFLICT", message: "Order cannot be reviewed", correlationId, retryable: false });
  },
};

async function ready() {
  const database = (await ping()) ? ("ok" as const) : ("unavailable" as const);
  return { status: database, dependencies: { database } };
}

export function startCommerceService() {
  createServiceServer({ name: "commerce", version: "v1", port: getPort("COMMERCE_PORT", 4104), health, ready, routes, internalToken: process.env.ATELIER_INTERNAL_SERVICE_TOKEN }).listen(getPort("COMMERCE_PORT", 4104));

  if (process.env.EVENT_BROKER_URL) {
    runOutboxPublisher({
      schema: "commerce",
      brokerUrl: process.env.EVENT_BROKER_URL,
      exchange: process.env.EVENT_EXCHANGE ?? "atelier.events.v1",
      producer: "commerce",
    });
  }

  /**
   * Stripe's checkout.session.expired webhook is the normal way an abandoned
   * checkout closes, but it can be late or never arrive (local dev, outages), which
   * left orders pending forever and inflated the dashboards. This sweep closes
   * them on our own clock, after asking Stripe so a paid session is never touched.
   */
  async function runAbandonedCheckoutSweep(): Promise<void> {
    const correlationId = crypto.randomUUID();
    try {
      const result = await sweepAbandonedCheckouts({
        findStale: findStaleOpenCheckoutSessions,
        stripeStatus: async (id) => {
          if (!isStripeSession(id)) return "unpaid"; // MoMo / bank sessions cannot be asked: a late webhook reopens an expired one
          try {
            return (await retrieveCheckoutSession(id)).payment_status === "paid" ? "paid" : "unpaid";
          } catch {
            return "unknown";
          }
        },
        closeAtStripe: async (id) => (isStripeSession(id) ? closeCheckoutSession(id) : "closed"),
        confirmPaid: async (stripeSessionId, cid) => {
          if (await confirmCheckoutSession(stripeSessionId, cid)) await synchronizeInventory(stripeSessionId, cid);
        },
        expire: handlePaymentFailed,
        release: releaseReservationsBestEffort,
        log: (level, message, meta) => logger[level](message, { correlationId, ...meta }),
      }, CHECKOUT_WINDOW_MINUTES, correlationId);
      if (result.expired > 0 || result.skipped > 0 || result.confirmed > 0) logger.info("swept abandoned checkouts", { correlationId, ...result });
    } catch (error) {
      logger.error("abandoned checkout sweep failed", { correlationId, error: String(error) });
    }
  }

  /** A shipped order the buyer never confirms completes by itself ORDER_AUTO_COMPLETE_HOURS (default 48) after it shipped. */
  async function runShippedOrderSweep(): Promise<void> {
    const correlationId = crypto.randomUUID();
    try {
      const result = await sweepShippedOrders({ complete: autoCompleteShippedOrders }, parseAutoCompleteHours(process.env.ORDER_AUTO_COMPLETE_HOURS), new Date(), correlationId);
      if (result.completed > 0) logger.info("swept shipped orders", { correlationId, ...result });
    } catch (error) {
      logger.error("shipped order sweep failed", { correlationId, error: String(error) });
    }
  }

  async function runInventoryReconciliation() {
    try {
      for (const id of await findInventoryReconciliationSessions()) await synchronizeInventory(id, crypto.randomUUID());
    } catch (error) { logger.error("inventory reconciliation failed", { error }); }
  }
  setTimeout(runInventoryReconciliation, 1000);
  setInterval(runInventoryReconciliation, 30_000);
  setTimeout(runAbandonedCheckoutSweep, 15_000);
  setInterval(runAbandonedCheckoutSweep, 60_000); // a minute, so an order is cancelled close to its 15-minute mark
  setTimeout(runShippedOrderSweep, 20_000);
  setInterval(runShippedOrderSweep, 60_000);
}
