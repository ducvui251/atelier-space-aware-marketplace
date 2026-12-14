"use client";

import * as React from "react";
import Image from "next/image";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, Trash2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { FilterChip } from "@/components/discovery/FilterChip";
import { Button } from "@/components/ui/button";
import { cn, loginHref } from "@/lib/utils";
import { artworkAspect, layoutWidthPct } from "@/lib/artwork-aspect";
import { LayoutScene } from "@/components/room/LayoutScene";
import { layoutLabels } from "@/lib/layout-labels";
import { SavedLayoutDialog, type SavedRoomEntry } from "@/components/room/SavedLayoutDialog";
import { useAuth, useApiResource } from "@/lib/client/hooks";
import { apiFetch, ApiError } from "@/lib/client/api";
import type { Artwork, RoomPreset } from "@/types";

export function RoomPlaceholder({ artworks, rooms }: { artworks: Artwork[]; rooms: RoomPreset[] }) {
  const router = useRouter();
  const { currentUser } = useAuth();
  const searchParams = useSearchParams();
  const queryArtworkId = searchParams.get("artwork");
  const available = artworks;

  const [roomId, setRoomId] = React.useState(rooms[0]?.id ?? "");
  const [artworkId, setArtworkId] = React.useState<string>(queryArtworkId ?? available[0]?.id ?? "");
  // Artworks picked from a search aren't in the server-provided starter list, so keep them here.
  const [picked, setPicked] = React.useState<Artwork[]>([]);
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<Artwork[] | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [scale, setScale] = React.useState(1);
  const [saving, setSaving] = React.useState(false);
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);
  const [positionX, setPositionX] = React.useState(50);
  const [positionY, setPositionY] = React.useState(14);
  const [dragging, setDragging] = React.useState(false);
  const canvasRef = React.useRef<HTMLDivElement>(null);
  const [openEntry, setOpenEntry] = React.useState<SavedRoomEntry | null>(null);

  function positionFromPointer(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 100;
    const y = ((clientY - rect.top) / rect.height) * 100;
    return {
      x: Math.min(92, Math.max(8, x)),
      y: Math.min(78, Math.max(4, y)),
    };
  }

  function handleDragStart(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function handleDragMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    const next = positionFromPointer(event.clientX, event.clientY);
    if (next) {
      setPositionX(next.x);
      setPositionY(next.y);
    }
  }

  function handleDragEnd(event: React.PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  }

  const { data: saved, refresh: refreshSaved } = useApiResource<{ items: SavedRoomEntry[] }>(currentUser ? "/api/rooms/saved" : null);

  React.useEffect(() => {
    if (queryArtworkId) setArtworkId(queryArtworkId);
  }, [queryArtworkId]);

  // Search the whole catalogue (this feature only) — debounced, and stale requests are dropped.
  React.useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/artworks?q=${encodeURIComponent(q)}&availability=available&limit=12`, { signal: controller.signal });
        const body = (await res.json()) as { items?: Artwork[] };
        if (!controller.signal.aborted) setResults(body.items ?? []);
      } catch {
        if (!controller.signal.aborted) setResults([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const room = rooms.find((r) => r.id === roomId) ?? rooms[0];
  const artwork = [...available, ...picked].find((a) => a.id === artworkId) ?? available[0];

  function choose(a: Artwork) {
    setPicked((current) => (current.some((p) => p.id === a.id) ? current : [...current, a]));
    setArtworkId(a.id);
  }
  const shown = results ?? available;

  if (!room || !artwork) return null;

  const widthPct = layoutWidthPct(artwork.orientation, scale);

  async function saveRoom() {
    if (!currentUser) {
      router.push(loginHref(location.pathname + location.search));
      return;
    }
    setSaving(true);
    setSavedMessage(null);
    try {
      const savedRoom = await apiFetch<{ id: string }>("/api/rooms", {
        method: "POST",
        body: JSON.stringify({ name: room.name, roomType: room.id, imageUrl: room.imageUrl }),
      });
      await apiFetch(`/api/rooms/${encodeURIComponent(savedRoom.id)}/placements`, {
        method: "POST",
        body: JSON.stringify({ artworkId: artwork.id, scale, positionX, positionY, rotation: 0 }),
      });
      setSavedMessage("This layout has been saved.");
      refreshSaved();
    } catch (error) {
      setSavedMessage(error instanceof ApiError ? error.message : "Couldn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function renameSaved(entry: SavedRoomEntry, name: string) {
    await apiFetch(`/api/rooms/${encodeURIComponent(entry.room.id)}`, { method: "PATCH", body: JSON.stringify({ name }) });
    setOpenEntry({ ...entry, room: { ...entry.room, name } });
    refreshSaved();
  }

  async function removeSaved(entry: SavedRoomEntry) {
    await apiFetch(`/api/rooms/${encodeURIComponent(entry.room.id)}/placements/${encodeURIComponent(entry.placement.id)}`, { method: "DELETE" });
    refreshSaved();
  }

  return (
    <div className="mt-8 flex flex-col gap-10">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        {/* Room canvas */}
        <div
          ref={canvasRef}
          className="relative aspect-[4/3] overflow-hidden rounded-xl bg-muted shadow-md md:aspect-[16/10]"
        >
          <Image
            src={room.imageUrl}
            alt={`${room.name} preview`}
            fill
            sizes="(max-width: 1024px) 100vw, 70vw"
            className="object-cover"
          />

          <div
            className={cn("absolute -translate-x-1/2 touch-none", dragging ? "cursor-grabbing" : "cursor-grab")}
            style={{ width: `${widthPct}%`, left: `${positionX}%`, top: `${positionY}%` }}
            onPointerDown={handleDragStart}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
          >
            <div
              className={cn(
                "relative w-full overflow-hidden rounded-sm border-[10px] border-surface/80 bg-muted shadow-lg",
                dragging && "ring-2 ring-surface",
                artworkAspect(artwork.orientation),
              )}
            >
              <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes="30vw" className="object-cover" />
            </div>
            <p className="mx-auto mt-2 w-fit max-w-full truncate rounded-full bg-foreground/70 px-3 py-1 text-center text-caption text-surface">
              {artwork.title}
            </p>
          </div>

          <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-foreground/60 px-3 py-1 text-caption text-surface">
            Drag the artwork to reposition it
          </p>
        </div>

        {/* Control rail */}
        <aside className="flex flex-col gap-6">
          <div className="rounded-lg border border-border bg-surface p-4">
            <p className="eyebrow mb-3">Artwork</p>
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search all artworks…"
                aria-label="Search artworks to place in the room"
                className="h-10 pl-9 pr-9 text-body-sm"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="focus-ring absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
            {searching ? (
              <p role="status" className="py-4 text-center text-caption text-muted-foreground">
                Searching…
              </p>
            ) : shown.length === 0 ? (
              <p role="status" className="py-4 text-center text-caption text-muted-foreground">
                No artworks match “{query.trim()}”.
              </p>
            ) : (
              <div className="grid max-h-56 grid-cols-4 gap-2 overflow-y-auto pr-1">
                {shown.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    title={`${a.title} — ${a.artist}`}
                    aria-label={`Preview ${a.title}`}
                    aria-pressed={a.id === artwork.id}
                    onClick={() => choose(a)}
                    className={cn(
                      "focus-ring relative aspect-[4/5] overflow-hidden rounded-md bg-muted",
                      a.id === artwork.id && "ring-2 ring-foreground ring-offset-1",
                    )}
                  >
                    <ArtworkImage src={a.imageUrl} alt={a.title} fill sizes="64px" className="object-cover" />
                  </button>
                ))}
              </div>
            )}
            <p className="mt-3 truncate text-caption text-muted-foreground">
              Selected: <span className="font-medium text-foreground">{artwork.title}</span> · {artwork.artist}
            </p>
          </div>

          <div className="rounded-lg border border-border bg-surface p-4">
            <p className="eyebrow mb-3">Room</p>
            <div className="flex flex-wrap gap-2">
              {rooms.map((r) => (
                <FilterChip
                  key={r.id}
                  label={r.name}
                  selected={r.id === roomId}
                  onClick={() => setRoomId(r.id)}
                />
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface p-4">
            <p className="eyebrow mb-3">Scale</p>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.05}
              value={scale}
              onChange={(e) => setScale(Number(e.target.value))}
              className="w-full"
              aria-label="Adjust artwork scale"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Button onClick={saveRoom} disabled={saving}>
              {saving ? "Saving…" : "Save this layout"}
            </Button>
            {savedMessage ? (
              <p role="status" className="text-caption text-muted-foreground">
                {savedMessage}
              </p>
            ) : null}
          </div>
        </aside>
      </div>

      {currentUser && saved && saved.items.length > 0 ? (
        <div>
          <p className="eyebrow mb-3">Saved ({saved.items.length})</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {saved.items.map((entry) => (
              <div key={entry.placement.id} className="group relative overflow-hidden rounded-lg border border-border bg-surface">
                {entry.artwork ? (
                  <button type="button" onClick={() => setOpenEntry(entry)} className="focus-ring block w-full text-left" aria-label={`Open saved layout: ${entry.artwork.title} in ${entry.room.name}`}>
                    <div className="relative aspect-[16/10] overflow-hidden bg-muted">
                      <LayoutScene room={entry.room} placement={entry.placement} artwork={entry.artwork} sizes="(max-width: 640px) 50vw, 320px" frameClassName="border-[3px]" />
                    </div>
                    <div className="p-2">
                      <p className="truncate text-caption font-medium text-foreground">{layoutLabels(entry.room, entry.artwork.title, rooms).title}</p>
                      <p className="truncate text-caption text-muted-foreground">{layoutLabels(entry.room, entry.artwork.title, rooms).roomName}</p>
                    </div>
                  </button>
                ) : (
                  <button type="button" onClick={() => setOpenEntry(entry)} className="focus-ring block w-full p-2 text-left text-caption text-muted-foreground">
                    This artwork no longer exists
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Remove saved layout"
                  onClick={() => removeSaved(entry)}
                  className="focus-ring absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-background/90 text-foreground opacity-0 [@media(hover:none)]:opacity-100 transition-opacity hover:bg-destructive-soft hover:text-destructive group-hover:opacity-100"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <SavedLayoutDialog entry={openEntry} rooms={rooms} onClose={() => setOpenEntry(null)} onDelete={removeSaved} onRename={renameSaved} />
    </div>
  );
}

