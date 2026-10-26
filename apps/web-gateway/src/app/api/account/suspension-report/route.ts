import type { NextRequest } from "next/server";
import { SuspensionReportRequestSchema } from "@atelier/contracts";
import { signPrincipal } from "@atelier/config/principal";
import { requestService, ServiceClientError } from "@/lib/gateway/http-client";
import { getAuthUser } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

const TIMEOUT_MS = 8000;

/**
 * A suspended artist is signed out everywhere except here and `/api/account/me`: this is how they write to the admin.
 * Only a suspended artist gets through; the account service checks the same and enforces the once-per-24-hours rule.
 */
async function suspendedArtist(request: NextRequest) {
  const user = await getAuthUser(request, { allowSuspended: true });
  if (!user) return { error: errorResponse("Unauthorized", 401) };
  if (!user.suspension || user.role !== "artist") return { error: errorResponse("Only a suspended artist account can file a report", 403) };
  return { user };
}

const headers = (request: NextRequest, userId: string): Record<string, string> => ({
  "x-principal": signPrincipal(userId),
  ...(request.headers.get("authorization") ? { authorization: request.headers.get("authorization")! } : {}),
});

export async function GET(request: NextRequest) {
  const { user, error } = await suspendedArtist(request);
  if (!user) return error;
  try {
    return json(await requestService("account", "/v1/account/me/suspension-report", { headers: headers(request, user.id), timeoutMs: TIMEOUT_MS }));
  } catch {
    return errorResponse("Couldn't check your reports right now. Please try again.", 502);
  }
}

export async function POST(request: NextRequest) {
  const { user, error } = await suspendedArtist(request);
  if (!user) return error;
  const parsed = SuspensionReportRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse("Write a message of 1 to 1000 characters", 400);
  try {
    const result = await requestService("account", "/v1/account/me/suspension-report", {
      method: "POST",
      body: { message: parsed.data.message },
      headers: headers(request, user.id),
      timeoutMs: TIMEOUT_MS,
    });
    return json(result, 201);
  } catch (caught) {
    if (caught instanceof ServiceClientError && caught.status === 429) {
      return json({ error: caught.message, nextReportAt: caught.body?.nextReportAt ?? null }, 429);
    }
    if (caught instanceof ServiceClientError && caught.status >= 400 && caught.status < 500) return errorResponse(caught.message, caught.status);
    return errorResponse("Couldn't send your report right now. Please try again.", 502);
  }
}
