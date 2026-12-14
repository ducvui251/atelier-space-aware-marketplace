import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { listArtworksByIds } from "@/lib/gateway/clients/artwork.client";
import { getPickedForYou } from "@/lib/gateway/clients/recommendation.client";
import { getAuthUser } from "@/lib/server/auth";
import { TasteSignalSchema, type Artwork } from "@atelier/contracts";

const BodySchema = z.object({ signals: z.array(TasteSignalSchema).max(100) });

/**
 * Public. Home "Picked for you": the browser sends what it remembers this visitor doing (moods picked, works opened,
 * saved, carted); a signed-in buyer's saved works are added by the recommendation service. Answers the works themselves.
 */
export async function POST(request: NextRequest) {
  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid signals" }, { status: 400 });
  const user = await getAuthUser(request);
  const buyerId = user?.role === "buyer" ? user.id : undefined;
  const empty = { items: [] as Artwork[], fresh: [] as string[], basis: null };
  if (parsed.data.signals.length === 0 && !buyerId) return NextResponse.json(empty);
  try {
    const picked = await getPickedForYou({ buyerId, signals: parsed.data.signals, limit: 8 });
    const works = await listArtworksByIds(picked.items.map((item) => item.artworkId));
    const byId = new Map(works.map((work) => [work.id, work]));
    const items = picked.items.flatMap((item) => byId.get(item.artworkId) ?? []);
    return NextResponse.json(
      { items, fresh: picked.items.filter((item) => item.fresh).map((item) => item.artworkId), basis: picked.basis },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    // An optional section: the home page simply leaves it out.
    return NextResponse.json(empty);
  }
}
