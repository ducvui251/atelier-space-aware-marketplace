"use client";

import { usePortalContainer } from "@/components/ui/portal-container";
import * as React from "react";
import Link from "next/link";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowUpRight, Pencil, Star, Trash2, X } from "lucide-react";
import type { Exhibition } from "@atelier/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/admin/ArtworkReviewFields";
import { ExhibitionMusicButton } from "@/components/admin/ExhibitionMusicButton";
import { parseDbTime } from "@/components/admin/user-rows";
import { apiFetch } from "@/lib/client/api";
import { useApiResource } from "@/lib/client/hooks";
import { exhibitionActions, exhibitionStatusLabel } from "@/lib/admin-exhibitions";
import { exhibitionTypeLabel } from "@/lib/private-group-ui";

const when = (value: string) => parseDbTime(value).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function statusBadgeVariant(status: Exhibition["status"]): "success" | "warning" | "neutral" {
  if (status === "published") return "success";
  if (status === "archived") return "neutral";
  return "warning";
}

/** Everything about one exhibition in one place, so the admin does not have to leave the admin area. Hook-free for tests. */
export function ExhibitionDetailBody({ exhibition, creatorName }: { exhibition: Exhibition; creatorName?: string }) {
  const slots = exhibition.totalSlots ? `${exhibition.usedSlots ?? 0} of ${exhibition.totalSlots} slots` : null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 pr-8">
        <h2 className="text-h3 font-medium text-foreground">{exhibition.title}</h2>
        <Badge variant={statusBadgeVariant(exhibition.status)}>{exhibitionStatusLabel(exhibition.status)}</Badge>
        {exhibition.featured ? <Badge variant="outline" className="gap-1"><Star className="size-3" aria-hidden />Featured</Badge> : null}
      </div>
      <p className="mt-0.5 text-caption text-muted-foreground">/exhibitions/{exhibition.slug}</p>

      {exhibition.description ? <p className="mt-4 whitespace-pre-wrap break-words text-body-sm text-foreground">{exhibition.description}</p> : null}

      <div className="mt-5 grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
        <Field label="Type">{exhibitionTypeLabel(exhibition.type)}</Field>
        <Field label="Created by">
          {creatorName ?? (exhibition.creatorType === "admin" ? "Admin" : "Artist")}
          <span className="block break-all font-mono text-caption text-muted-foreground">{exhibition.creatorId}</span>
        </Field>
        <Field label="Artworks">{exhibition.artworkCount} artwork{exhibition.artworkCount === 1 ? "" : "s"}{slots ? ` · ${slots}` : ""}</Field>
        <Field label="Created">{when(exhibition.createdAt)}</Field>
      </div>
    </>
  );
}

/** The exhibition popup: details plus publish / unpublish, open in the editor (new tab) and delete. */
export function ExhibitionModal({ exhibition, onClose, onChanged }: { exhibition: Exhibition | null; onClose: () => void; onChanged: () => void }) {
  const portalContainer = usePortalContainer(); // dialogs open inside the themed workspace
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = React.useState(false);
  const { data: artist } = useApiResource<{ displayName: string }>(exhibition?.creatorType === "artist" ? `/api/artists/${encodeURIComponent(exhibition.creatorId)}` : null);

  React.useEffect(() => {
    setError(null);
    setConfirmingDelete(false);
  }, [exhibition?.id]);

  async function run(request: () => Promise<unknown>, closeAfter = false) {
    setBusy(true);
    setError(null);
    try {
      await request();
      onChanged();
      if (closeAfter) onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogPrimitive.Root open={exhibition !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal container={portalContainer}>
        <DialogPrimitive.Overlay className="modal-overlay fixed inset-0 z-50 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[min(94vw,640px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface p-6 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0">
          <DialogPrimitive.Title className="sr-only">{exhibition?.title ?? "Exhibition"}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Exhibition details and admin actions</DialogPrimitive.Description>
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
          {exhibition ? (
            <>
              <ExhibitionDetailBody exhibition={exhibition} creatorName={artist?.displayName} />
              <div className="mt-6 flex flex-col gap-3 border-t border-border pt-5">
                <div className="flex flex-wrap gap-2">
                  {exhibitionActions(exhibition.status).map((action) => (
                    <Button key={action.label} size="sm" disabled={busy} onClick={() => void run(() => apiFetch(`/api/exhibitions/${encodeURIComponent(exhibition.id)}`, { method: "PATCH", body: JSON.stringify({ status: action.status }) }))}>
                      {action.label}
                    </Button>
                  ))}
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => apiFetch(`/api/exhibitions/${encodeURIComponent(exhibition.id)}`, { method: "PATCH", body: JSON.stringify({ featured: !exhibition.featured }) }))}>
                    {exhibition.featured ? "Remove from featured" : "Feature"}
                  </Button>
                  {["artists", "published"].includes(exhibition.status) ? (
                    <Button size="sm" variant="secondary" asChild>
                      <Link href={`/exhibitions/${exhibition.slug}`} target="_blank"><ArrowUpRight className="size-3.5" /> View live</Link>
                    </Button>
                  ) : null}
                  <ExhibitionMusicButton exhibition={exhibition} onChanged={onChanged} />
                  <Button size="sm" variant="secondary" asChild>
                    <Link href={`/exhibitions/manage/${exhibition.id}`} target="_blank"><Pencil className="size-3.5" /> Open editor</Link>
                  </Button>
                </div>
                {confirmingDelete ? (
                  <div className="rounded-md border border-destructive/40 bg-destructive-soft px-3 py-3">
                    <p className="text-body-sm text-destructive-foreground">Delete “{exhibition.title}” and all of its artwork placements? This cannot be undone.</p>
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" variant="outline" className="border-destructive/50 text-destructive-foreground hover:bg-destructive-soft" disabled={busy} onClick={() => void run(() => apiFetch(`/api/exhibitions/${encodeURIComponent(exhibition.id)}`, { method: "DELETE" }), true)}>
                        {busy ? "Deleting…" : "Delete permanently"}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmingDelete(false)}>Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <Button size="sm" variant="ghost" className="w-fit text-destructive-foreground" disabled={busy} onClick={() => setConfirmingDelete(true)}>
                    <Trash2 className="size-3.5" /> Delete exhibition
                  </Button>
                )}
                {error ? <p role="alert" className="text-caption text-destructive-foreground">{error}</p> : null}
              </div>
            </>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
