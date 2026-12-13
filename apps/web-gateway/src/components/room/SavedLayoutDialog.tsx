"use client";

import * as React from "react";
import Link from "next/link";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Download, Pencil, Trash2, X } from "lucide-react";
import { LayoutScene } from "@/components/room/LayoutScene";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { layoutLabels } from "@/lib/layout-labels";
import { artworkAspectRatio, layoutWidthPct } from "@/lib/artwork-aspect";
import type { Artwork, BuyerRoom, Placement, RoomPreset } from "@/types";

export interface SavedRoomEntry {
  room: BuyerRoom;
  placement: Placement;
  artwork: Artwork | null;
}

/** Loads through the Next image optimizer so the file is same-origin and the canvas is never tainted. */
function loadImage(url: string): Promise<HTMLImageElement> {
  const src = url.startsWith("/") ? url : `/_next/image?url=${encodeURIComponent(url)}&w=1920&q=90`;
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed to load"));
    img.src = src;
  });
}

/** object-cover: fill the box, crop the overflow, keep the centre. */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

/** Paints the same composition as the on-screen scene (16:10 room, framed artwork) to a PNG. */
async function renderPng(entry: SavedRoomEntry & { artwork: Artwork }, sceneWidthPx: number): Promise<Blob> {
  const W = 1920;
  const H = 1200;
  const [room, art] = await Promise.all([loadImage(entry.room.imageUrl ?? ""), loadImage(entry.artwork.imageUrl)]);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");

  drawCover(ctx, room, 0, 0, W, H);

  const outerW = (W * layoutWidthPct(entry.artwork.orientation, entry.placement.scale)) / 100;
  const outerH = outerW / artworkAspectRatio(entry.artwork.orientation);
  const left = (W * entry.placement.positionX) / 100 - outerW / 2;
  const top = (H * entry.placement.positionY) / 100;
  const border = (10 * W) / sceneWidthPx; // the on-screen frame is a 10px border

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.3)";
  ctx.shadowBlur = (24 * W) / sceneWidthPx;
  ctx.shadowOffsetY = (10 * W) / sceneWidthPx;
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillRect(left, top, outerW, outerH);
  ctx.restore();
  drawCover(ctx, art, left + border, top + border, outerW - 2 * border, outerH - 2 * border);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("export failed"))), "image/png"));
}

export function SavedLayoutDialog({
  entry,
  rooms,
  onClose,
  onDelete,
  onRename,
}: {
  entry: SavedRoomEntry | null;
  rooms: RoomPreset[];
  onRename: (entry: SavedRoomEntry, name: string) => Promise<void>;
  onClose: () => void;
  onDelete: (entry: SavedRoomEntry) => Promise<void>;
}) {
  const sceneRef = React.useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Kept so the visitor can open the file if their browser blocked the automatic download.
  const [image, setImage] = React.useState<{ url: string; name: string } | null>(null);

  // null = not renaming; otherwise the text in the name box.
  const [draft, setDraft] = React.useState<string | null>(null);
  const [renaming, setRenaming] = React.useState(false);

  React.useEffect(() => {
    setDraft(null);
    setConfirming(false);
    setError(null);
    setImage((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
  }, [entry?.placement.id]);

  async function saveImage() {
    if (!entry?.artwork || !sceneRef.current) return;
    setExporting(true);
    setError(null);
    try {
      const blob = await renderPng({ ...entry, artwork: entry.artwork }, sceneRef.current.clientWidth);
      const url = URL.createObjectURL(blob);
      const labels = layoutLabels(entry.room, entry.artwork.title, rooms);
      const name = `${labels.title} in ${labels.roomName}.png`.replace(/[\\/:*?"<>|]+/g, "");
      setImage({ url, name });
      // The link has to be in the document for every browser to honour the download.
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      setError("Couldn't create the image. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  async function rename(event: React.FormEvent) {
    event.preventDefault();
    const name = draft?.trim();
    if (!entry || !name) return;
    setRenaming(true);
    setError(null);
    try {
      await onRename(entry, name);
      setDraft(null);
    } catch {
      setError("Couldn't rename this layout. Please try again.");
    } finally {
      setRenaming(false);
    }
  }

  async function remove() {
    if (!entry) return;
    setDeleting(true);
    setError(null);
    try {
      await onDelete(entry);
      onClose();
    } catch {
      setError("Couldn't delete this layout. Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  const artwork = entry?.artwork ?? null;
  const labels = entry ? layoutLabels(entry.room, artwork?.title ?? "Saved layout", rooms) : null;

  return (
    <DialogPrimitive.Root open={entry !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/50 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[min(94vw,820px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-surface p-5 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 sm:p-6">
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
          <div className="flex items-center gap-2 pr-10">
            <DialogPrimitive.Title className={draft === null ? "min-w-0 truncate text-h3 font-medium text-foreground" : "sr-only"}>{labels?.title ?? "Saved layout"}</DialogPrimitive.Title>
            {entry && draft === null ? (
              <button type="button" aria-label="Edit layout name" onClick={() => setDraft(labels?.title ?? "")} className="focus-ring flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted">
                <Pencil className="size-4" />
              </button>
            ) : null}
            {draft !== null ? (
              <form onSubmit={rename} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <Input autoFocus aria-label="Layout name" value={draft} maxLength={80} onChange={(event) => setDraft(event.target.value)} className="h-10 min-w-0 flex-1" />
                <Button type="submit" disabled={renaming || !draft.trim()}>
                  {renaming ? "Saving…" : "Save name"}
                </Button>
                <Button type="button" variant="outline" onClick={() => setDraft(null)} disabled={renaming}>
                  Cancel
                </Button>
              </form>
            ) : null}
          </div>
          <DialogPrimitive.Description className="mt-0.5 text-caption text-muted-foreground">
            {labels ? (artwork && labels.title !== artwork.title ? `${artwork.title} · In ${labels.roomName}` : `In ${labels.roomName}`) : ""}
          </DialogPrimitive.Description>

          {entry && artwork ? (
            <div ref={sceneRef} className="relative mt-4 aspect-[16/10] overflow-hidden rounded-lg bg-muted">
              <LayoutScene room={entry.room} placement={entry.placement} artwork={artwork} sizes="(max-width: 840px) 94vw, 820px" />
            </div>
          ) : (
            <p className="mt-4 rounded-lg border border-dashed border-border-strong p-6 text-center text-body-sm text-muted-foreground">
              This artwork no longer exists.
            </p>
          )}

          {error ? (
            <p role="alert" className="mt-3 text-body-sm text-destructive">
              {error}
            </p>
          ) : null}
          {image ? (
            <p role="status" className="mt-3 text-body-sm text-muted-foreground">
              Image created: {image.name}. Check your Downloads folder, or{" "}
              <a href={image.url} target="_blank" rel="noreferrer" download={image.name} className="font-medium text-foreground underline underline-offset-2">
                open it in a new tab
              </a>{" "}
              to save it manually.
            </p>
          ) : null}

          {entry ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {artwork ? (
                <Button onClick={saveImage} disabled={exporting}>
                  <Download className="size-4" />
                  {exporting ? "Preparing…" : "Save as image"}
                </Button>
              ) : null}
              {artwork ? (
                <Button asChild variant="outline">
                  <Link href={`/artworks/${artwork.id}`}>View artwork</Link>
                </Button>
              ) : null}
              <span className="flex-1" />
              {confirming ? (
                <>
                  <span className="text-body-sm text-muted-foreground">Delete this layout?</span>
                  <Button variant="outline" onClick={() => setConfirming(false)} disabled={deleting}>
                    Cancel
                  </Button>
                  <Button onClick={remove} disabled={deleting} className="bg-destructive text-white hover:bg-destructive/90">
                    {deleting ? "Deleting…" : "Yes, delete"}
                  </Button>
                </>
              ) : (
                <Button variant="outline" onClick={() => setConfirming(true)}>
                  <Trash2 className="size-4" />
                  Delete layout
                </Button>
              )}
            </div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
