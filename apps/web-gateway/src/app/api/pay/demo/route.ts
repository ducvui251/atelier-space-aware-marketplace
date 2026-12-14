import type { NextRequest } from "next/server";
import { json, errorResponse } from "@/lib/server/respond";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { getDemoPayment, settleDemoPayment } from "@/lib/gateway/clients/commerce-checkout.client";

// DEMO ONLY. No sign-in: the phone that scans the QR has none. Commerce answers 404 unless DEMO_PAY_BASE_URL is set.
const failed = (error: unknown) =>
  error instanceof ServiceClientError && [400, 404].includes(error.status) ? errorResponse(error.message, error.status) : errorResponse("Could not reach the demo payment", 503);

export async function GET(request: NextRequest) {
  try {
    return json(await getDemoPayment(request.nextUrl.searchParams.get("code") ?? ""));
  } catch (error) {
    return failed(error);
  }
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { code?: unknown; action?: unknown } | null;
  try {
    return json(await settleDemoPayment(typeof body?.code === "string" ? body.code : "", body?.action === "cancel" ? "cancel" : "confirm"));
  } catch (error) {
    return failed(error);
  }
}
