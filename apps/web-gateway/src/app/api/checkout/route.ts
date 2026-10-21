import type { NextRequest } from "next/server";
import { getAuthUser } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { CheckoutClientRequestSchema } from "@atelier/contracts";
import { checkout } from "@/lib/gateway/clients/commerce-checkout.client";
import { ServiceClientError } from "@/lib/gateway/http-client";

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Unauthorized", 401);
  if (user.role !== "buyer") return errorResponse("Forbidden: requires buyer role", 403);

  const body = await request.json().catch(() => null);
  const parsed = CheckoutClientRequestSchema.safeParse(body);
  if (!parsed.success) return errorResponse("shippingAddress.{fullName,address,city,postalCode,phone} are required", 400);
  const { shippingAddress, method } = parsed.data;

  try {
    const result = await checkout(user.id, { shippingAddress, method }, request.headers.get("idempotency-key") ?? crypto.randomUUID(), user);
    return json(result, 201);
  } catch (error) {
    if (error instanceof ServiceClientError) {
      if (error.status < 500) return errorResponse(error.message, error.status);
      console.error("checkout failed upstream", { correlationId: error.correlationId, status: error.status });
      return errorResponse("Checkout is temporarily unavailable. Please try again.", 503);
    }
    console.error("checkout failed unexpectedly", error);
    return errorResponse("Checkout is temporarily unavailable. Please try again.", 503);
  }
}
