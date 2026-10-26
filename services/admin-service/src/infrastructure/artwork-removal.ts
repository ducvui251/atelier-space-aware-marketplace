import { InternalServiceError, requestInternalService } from "@atelier/config/service-client";

export type RemovalResult = { ok: true } | { error: "HAS_ORDERS" | "RESERVED" | "NOT_FOUND" };

/**
 * Permanently removes an artwork for the admin. The order history is the one thing that must never lose its artwork, so
 * the check runs first and fails closed (if commerce cannot answer, nothing is deleted); a live reservation is refused by
 * the artist service (409). Cart, saved and exhibition rows that still point at it are skipped by their readers.
 */
export async function removeArtwork(id: string, request: typeof requestInternalService = requestInternalService): Promise<RemovalResult> {
  const usage = await request<{ blocking: number; total: number }>("commerce", `/v1/commerce/artworks/${encodeURIComponent(id)}/order-usage`);
  if (usage.blocking > 0) return { error: "HAS_ORDERS" };
  try {
    await request("artist-artwork", `/v1/artist-artwork/artworks/${encodeURIComponent(id)}`, { method: "DELETE" });
    return { ok: true };
  } catch (error) {
    if (error instanceof InternalServiceError && error.status === 409) return { error: "RESERVED" };
    if (error instanceof InternalServiceError && error.status === 404) return { error: "NOT_FOUND" };
    throw error;
  }
}
