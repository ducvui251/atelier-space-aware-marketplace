"use client";

import { useEffect, useState } from "react";
import type { Exhibition, ExhibitionPlacement } from "@atelier/contracts";
import type { PlacedArtwork } from "../spatial/exhibition/ExhibitionLiveScene";

export interface LiveExhibitionSnapshot {
  status: Exhibition["status"];
  placements: ExhibitionPlacement[];
  placedArtworks: PlacedArtwork[];
}

export function useLiveExhibition(id: string, enabled: boolean, initial: LiveExhibitionSnapshot) {
  const [snapshot, setSnapshot] = useState(initial);
  const [synchronized, setSynchronized] = useState(false);
  const [connection, setConnection] = useState<"live" | "reconnecting" | "unavailable">("live");
  useEffect(() => {
    if (!enabled) return;
    setSynchronized(false);
    let stopped = false, running = false, pending = false;
    let etag = "";
    let controller: AbortController | undefined;
    let events: EventSource | undefined;
    async function refresh() {
      if (stopped || document.hidden) return;
      if (running) { pending = true; return; }
      running = true;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 8000);
      try {
        const response = await fetch(`/api/exhibitions/${encodeURIComponent(id)}/live`, { cache: "no-store", headers: etag ? { "If-None-Match": etag } : {}, signal: controller.signal });
        if (stopped) return;
        if (response.status === 401 || response.status === 403 || response.status === 404) {
          stopped = true;
          events?.close();
          setConnection("unavailable");
          return;
        }
        if (response.status !== 304) {
          if (!response.ok) throw new Error("Sync failed");
          const next: LiveExhibitionSnapshot = await response.json();
          if (stopped) return;
          etag = response.headers.get("etag") ?? "";
          setSnapshot(next);
        }
        setSynchronized(true);
        setConnection(events?.readyState === EventSource.OPEN ? "live" : "reconnecting");
      } catch {
        if (!stopped) setConnection("reconnecting");
      } finally {
        window.clearTimeout(timeout);
        running = false;
        if (pending && !stopped) { pending = false; void refresh(); }
      }
    }
    const onChange = (event: Event) => {
      if ((event as CustomEvent<string>).detail === id) { etag = ""; void refresh(); }
    };
    const connect = () => {
      if (stopped) return;
      if (document.hidden) { events?.close(); events = undefined; return; }
      if (events) return;
      events = new EventSource(`/api/exhibitions/${encodeURIComponent(id)}/events`);
      // Ready follows subscription registration, so this snapshot also covers reconnect gaps.
      events.addEventListener("ready", () => void refresh());
      events.addEventListener("changed", () => void refresh());
      events.onerror = () => {
        if (!stopped) { setConnection("reconnecting"); void refresh(); }
      };
    };
    const onFocus = () => connect();
    connect();
    window.addEventListener("exhibition-contributions-changed", onChange);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      stopped = true;
      controller?.abort();
      events?.close();
      window.removeEventListener("exhibition-contributions-changed", onChange);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [id, enabled]);
  return { snapshot: enabled ? snapshot : initial, connection, synchronized: !enabled || synchronized };
}
