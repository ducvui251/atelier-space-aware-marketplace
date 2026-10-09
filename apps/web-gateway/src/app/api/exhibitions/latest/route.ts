import { listPublishedExhibitions } from "@/lib/gateway/clients/exhibition.client";
import { pickLatestPublished } from "@/lib/stage/latest-exhibition";
import { json } from "@/lib/server/respond";

/** Public: where the Exhibitions door leads. Never fails the page: any problem answers { slug: null } (no door shot). */
export async function GET() {
  try {
    return json({ slug: pickLatestPublished(await listPublishedExhibitions()) });
  } catch {
    return json({ slug: null });
  }
}
