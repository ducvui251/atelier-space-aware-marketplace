import type { NextRequest } from "next/server";
import { relaySepayWebhook } from "@/lib/gateway/clients/commerce-checkout.client";

/** SePay bank-transfer webhook. Commerce checks the `Authorization: Apikey ...` header and matches the transfer to an order. */
export async function POST(request: NextRequest) {
  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return new Response("Malformed body", { status: 400 });
  }
  try {
    await relaySepayWebhook(payload, request.headers.get("authorization") ?? undefined);
  } catch {
    return new Response("Failed to relay webhook", { status: 502 });
  }
  return Response.json({ success: true });
}
