import { getServiceConfig } from "@atelier/config";
import { isGroupExhibition } from "@atelier/contracts";
import { canViewForViewer } from "@/lib/exhibition-visibility";
import type { NextRequest } from "next/server";
import { exhibitionLookups, getExhibitionViewer } from "@/lib/server/exhibition-access";
import { findExhibitionById } from "@/lib/gateway/clients/exhibition.client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization" };
  const abort = new AbortController();
  const cancel = () => abort.abort();
  request.signal.addEventListener("abort", cancel, { once: true });
  // Rotate the connection to recheck session/verification even when no gallery events occur.
  const lifetime = setTimeout(cancel, 60000);
  const cleanup = () => { clearTimeout(lifetime); request.signal.removeEventListener("abort", cancel); abort.abort(); };
  try {
    const { id } = await params;
    const exhibition = await findExhibitionById(id);
    if (!exhibition || !isGroupExhibition(exhibition.type) || !(await canViewForViewer(exhibition, await getExhibitionViewer(request), exhibitionLookups))) {
      cleanup();
      return Response.json({ error: "Exhibition unavailable" }, { status: 404, headers });
    }
    const baseUrl = getServiceConfig("room-preview").baseUrl?.replace(/\/$/, "");
    const upstream = await fetch(`${baseUrl}/v1/room-preview/exhibitions/${encodeURIComponent(id)}/events`, {
      headers: { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN ?? "", accept: "text/event-stream" },
      cache: "no-store", signal: abort.signal,
    });
    if (!upstream.ok || !upstream.body) throw new Error("Live stream unavailable");
    const reader = upstream.body.getReader();
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const next = await reader.read();
          if (next.done) { cleanup(); controller.close(); }
          else controller.enqueue(next.value);
        } catch { cleanup(); controller.close(); }
      },
      async cancel() { cleanup(); await reader.cancel().catch(() => undefined); },
    });
    return new Response(stream, { headers: { ...headers, "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" } });
  } catch {
    cleanup();
    return Response.json({ error: "Live stream unavailable" }, { status: 503, headers });
  }
}
