import type { NextRequest } from "next/server";
import { ExploreQuerySchema } from "@atelier/contracts";
import { getExploreStatus } from "@/lib/gateway/clients/explore.client";
import { json } from "@/lib/server/respond";

/** Decorative badge data: never fails the page, so any problem degrades to no items. */
export async function GET(request: NextRequest) {
  const parsed = ExploreQuerySchema.safeParse({ artworkIds: request.nextUrl.searchParams.get("ids") ?? "" });
  if (!parsed.success) return json({ items: [] });
  try {
    return json({ items: await getExploreStatus(parsed.data.artworkIds) });
  } catch {
    return json({ items: [] });
  }
}
