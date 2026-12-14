import type { NextRequest } from "next/server";
import { relayMomoIpn } from "@/lib/gateway/clients/commerce-checkout.client";

/**
 * MoMo IPN. Unauthenticated by design (MoMo is not a logged-in user): the HMAC signature is verified by Commerce, which also dedupes
 * redeliveries, so this only relays the body. A non-2xx answer makes MoMo retry.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return new Response("Malformed body", { status: 400 });
  }
  try {
    await relayMomoIpn(body);
  } catch {
    return new Response("Failed to relay IPN", { status: 502 });
  }
  return new Response(null, { status: 204 });
}
