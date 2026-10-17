import { getPool, type PoolClient } from "@atelier/persistence";
import type { ServiceRouteHandler } from "@atelier/config/http";

type Subscriber = { changed: () => void; disconnected: () => void };
const subscribers = new Map<string, Set<Subscriber>>();
let listener: PoolClient | undefined;
let connecting: Promise<void> | undefined;

async function ensureListener() {
  if (listener) return;
  if (connecting) return connecting;
  connecting = (async () => {
    const client = await getPool().connect();
    let lost = false;
    const disconnect = () => {
      if (lost) return;
      lost = true;
      if (listener === client) listener = undefined;
      client.release(true);
      for (const group of [...subscribers.values()]) for (const subscriber of [...group]) subscriber.disconnected();
    };
    client.on("error", disconnect);
    client.on("end", disconnect);
    client.on("notification", notification => {
      if (notification.channel !== "atelier_exhibition_changed" || !notification.payload) return;
      for (const subscriber of subscribers.get(notification.payload) ?? []) subscriber.changed();
    });
    try {
      await client.query("LISTEN atelier_exhibition_changed");
      if (lost) throw new Error("Live listener disconnected");
      listener = client;
    } catch (error) { disconnect(); throw error; }
  })();
  try { await connecting; } finally { connecting = undefined; }
}

/** One database listener per process; viewers share notifications without database polling. */
export const streamExhibitionChanges: ServiceRouteHandler = async ({ url, response }) => {
  const id = url.pathname.split("/")[4] ?? "";
  await ensureListener();
  if (response.destroyed) return;
  response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
  const write = (data: string) => { if (!response.write(data)) response.destroy(); };
  const subscriber: Subscriber = { changed: () => write("event: changed\ndata: {}\n\n"), disconnected: () => response.end() };
  const group = subscribers.get(id) ?? new Set<Subscriber>();
  group.add(subscriber);
  subscribers.set(id, group);
  const heartbeat = setInterval(() => write(": heartbeat\n\n"), 15000);
  response.on("close", () => {
    clearInterval(heartbeat);
    group.delete(subscriber);
    if (!group.size) subscribers.delete(id);
  });
  write("retry: 3000\nevent: ready\ndata: {}\n\n");
};
