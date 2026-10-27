import type { NextRequest } from "next/server";
import { findArtist } from "@/lib/gateway/clients/artwork.client";
import { json, errorResponse } from "@/lib/server/respond";

/** Anyone can read this: the review history, the artist's message to the admin, the suspension flag and the shipping origin stay private. */
const PRIVATE_FIELDS = [
  "verificationNote", "resubmissionMessage", "resubmittedAt", "suspended", "reviewedBy", "reviewedAt",
  "originPhone", "originEmail", "originPostalCode", "originCountry", "originState",
] as const;

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const artist = await findArtist(id);
  if (!artist) return errorResponse("Artist not found", 404);
  const publicArtist: Record<string, unknown> = { ...artist };
  for (const field of PRIVATE_FIELDS) delete publicArtist[field];
  return json(publicArtist);
}
