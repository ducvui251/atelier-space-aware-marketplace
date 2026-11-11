"use client";

import { usePortalContainer } from "@/components/ui/portal-container";
import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Music2, X } from "lucide-react";
import type { Exhibition, MusicTrack } from "@atelier/contracts";
import { MusicPicker } from "@/components/admin/MusicPicker";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/client/api";
import { useApiResource } from "@/lib/client/hooks";

/** "Music" next to View live: pick the track this exhibition plays, or fall back to the homepage track. */
export function ExhibitionMusicButton({ exhibition, onChanged, variant = "secondary" }: { exhibition: Exhibition; onChanged: () => void; variant?: "secondary" | "outline" }) {
  const portalContainer = usePortalContainer(); // dialogs open inside the themed workspace
  const [open, setOpen] = React.useState(false);
  const [value, setValue] = React.useState<string | null>(exhibition.musicTrackId ?? null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const { data } = useApiResource<{ items: MusicTrack[] }>(open ? "/api/music/tracks" : null);

  React.useEffect(() => {
    setValue(exhibition.musicTrackId ?? null);
    setError(null);
  }, [exhibition.id, exhibition.musicTrackId]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/exhibitions/${encodeURIComponent(exhibition.id)}`, { method: "PATCH", body: JSON.stringify({ musicTrackId: value }) });
      setOpen(false);
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <Button size="sm" variant={variant}>
          <Music2 className="size-3.5" aria-hidden /> Music
        </Button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal container={portalContainer}>
        <DialogPrimitive.Overlay className="modal-overlay fixed inset-0 z-50" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-surface p-6 shadow-lg">
          <DialogPrimitive.Title className="text-h3 font-medium text-foreground">Exhibition music</DialogPrimitive.Title>
          <DialogPrimitive.Description className="mt-1 text-body-sm text-muted-foreground">Plays while visitors are in “{exhibition.title}”.</DialogPrimitive.Description>
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
            <X className="size-4" aria-hidden />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
          <div className="mt-5">
            <MusicPicker tracks={data?.items ?? []} value={value} onChange={setValue} noneLabel="Use homepage music" disabled={busy || !data} />
          </div>
          {error ? <p role="alert" className="mt-3 text-caption text-destructive-foreground">{error}</p> : null}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button size="sm" onClick={() => void save()} disabled={busy || !data || value === (exhibition.musicTrackId ?? null)}>{busy ? "Saving" : "Save"}</Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
