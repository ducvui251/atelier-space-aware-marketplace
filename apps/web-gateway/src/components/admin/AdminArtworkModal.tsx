"use client";

import { usePortalContainer } from "@/components/ui/portal-container";
import * as React from "react";
import Link from "next/link";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Field, ReasonBadge, WhatChanged } from "@/components/admin/ArtworkReviewFields";
import { ReviewActions } from "@/components/admin/ReviewActions";
import { AiReviewSection } from "@/components/admin/AiReviewSection";
import { isAiLabelled } from "@atelier/contracts";
import { parseDbTime } from "@/components/admin/user-rows";
import { apiFetch } from "@/lib/client/api";
import { formatPrice } from "@/lib/utils";
import type { Artwork } from "@/types";

export function statusVariant(status: string): "warning" | "success" | "destructive" {
  if (status === "verified") return "success";
  if (status === "rejected") return "destructive";
  return "warning";
}

/** Everything the admin needs to judge or manage an artwork, in one popup instead of a long page. Hook-free for tests. */
export function ArtworkDetailBody({ artwork }: { artwork: Artwork }) {
  return (
    <>
      <div className="flex items-start gap-4 pr-8">
        <div className="relative size-20 shrink-0 overflow-hidden rounded-md bg-muted">
          <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes="80px" className="object-cover" />
        </div>
        <div className="min-w-0 flex-1">
          <DialogTitle>{artwork.title}</DialogTitle>
          <p className="mt-0.5 text-caption text-muted-foreground">
            {artwork.artist} · {isAiLabelled(artwork) ? "AI-generated, for viewing only" : formatPrice(artwork.price, artwork.currency)}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant={statusVariant(artwork.verificationStatus)} className="capitalize">{artwork.verificationStatus}</Badge>
            {artwork.verificationStatus === "pending" ? <ReasonBadge artwork={artwork} /> : null}
          </div>
        </div>
      </div>

      <div className="mt-5">
        <WhatChanged artwork={artwork} />
      </div>

      {artwork.verificationStatus === "rejected" && artwork.verificationNote ? (
        <p className="mt-4 rounded-md border border-border bg-muted/40 px-3 py-2 text-body-sm text-foreground">
          <span className="font-medium">Rejected because:</span> {artwork.verificationNote}
        </p>
      ) : null}

      <div className="mt-5 grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
        <Field label="Artwork type">{artwork.medium || "—"}</Field>
        <Field label="Edition">{artwork.editionType === "limited-edition" ? "Limited edition" : "Original"}</Field>
        <Field label="Dimensions">{artwork.widthCm} × {artwork.heightCm} cm</Field>
        <Field label="Year">{artwork.year || "—"}</Field>
        <Field label="Availability"><span className="capitalize">{artwork.availability}</span></Field>
        <Field label="Submitted">{parseDbTime(artwork.createdAt).toLocaleString("en-US")}</Field>
      </div>

      {artwork.description ? (
        <div className="mt-5">
          <Field label="Description"><span className="whitespace-pre-wrap break-words">{artwork.description}</span></Field>
        </div>
      ) : null}
    </>
  );
}

/** Title that is a real Radix title when inside the dialog and a plain heading in tests (no dialog context there). */
function DialogTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="truncate text-h3 font-medium text-foreground">{children}</h2>;
}

export type DeleteState = { confirming: boolean; busy: boolean; error: string | null };

export function deleteErrorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Couldn't delete the artwork. Try again.";
}

export function DeleteArtworkView({ state, onAsk, onCancel, onConfirm }: { state: DeleteState; onAsk: () => void; onCancel: () => void; onConfirm: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      {state.confirming ? (
        <div className="rounded-md border border-destructive/40 bg-destructive-soft px-3 py-3">
          <p className="text-body-sm text-destructive-foreground">Deleting removes this artwork from the whole site and cannot be undone. Artworks with orders are refused.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="border-destructive/50 text-destructive-foreground hover:bg-destructive-soft" disabled={state.busy} onClick={onConfirm}>
              {state.busy ? "Deleting…" : "Delete permanently"}
            </Button>
            <Button size="sm" variant="ghost" disabled={state.busy} onClick={onCancel}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="ghost" className="w-fit text-destructive-foreground" onClick={onAsk}>
          <Trash2 className="size-3.5" /> Delete artwork
        </Button>
      )}
      {state.error ? <p role="alert" className="text-caption text-destructive-foreground">{state.error}</p> : null}
    </div>
  );
}

function DeleteArtwork({ artwork, onDeleted }: { artwork: Artwork; onDeleted: () => void }) {
  const [state, setState] = React.useState<DeleteState>({ confirming: false, busy: false, error: null });
  async function remove() {
    setState((s) => ({ ...s, busy: true, error: null }));
    try {
      await apiFetch(`/api/admin/artworks/${encodeURIComponent(artwork.id)}`, { method: "DELETE" });
      onDeleted();
    } catch (error) {
      setState({ confirming: true, busy: false, error: deleteErrorMessage(error) });
    }
  }
  return <DeleteArtworkView state={state} onAsk={() => setState({ confirming: true, busy: false, error: null })} onCancel={() => setState({ confirming: false, busy: false, error: null })} onConfirm={() => void remove()} />;
}

/**
 * The artwork popup shared by the pending queue and the All artworks list. A pending artwork gets Approve / Reject
 * (`review`); any artwork can be opened in the full form or deleted.
 */
export function AdminArtworkModal({ artwork, open, onOpenChange, review, onChanged }: {
  artwork: Artwork | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  review?: { onApprove: () => Promise<void>; onReject: (reason: string) => Promise<void> };
  /** The list should reload (an artwork was deleted). */
  onChanged: () => void;
}) {
  const portalContainer = usePortalContainer(); // dialogs open inside the themed workspace
  if (!artwork) return null;
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal container={portalContainer}>
        <DialogPrimitive.Overlay className="modal-overlay fixed inset-0 z-50 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[min(94vw,640px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface p-6 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0">
          <DialogPrimitive.Title className="sr-only">{artwork.title}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Artwork details and admin actions</DialogPrimitive.Description>
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>

          <ArtworkDetailBody artwork={artwork} />
          <AiReviewSection artwork={artwork} onChanged={() => { onOpenChange(false); onChanged(); }} />

          <div className="mt-6 flex flex-col gap-4 border-t border-border pt-5">
            {review && artwork.verificationStatus === "pending" ? (
              <ReviewActions
                onApprove={review.onApprove}
                onReject={review.onReject}
                leading={
                  <Button size="sm" variant="secondary" asChild>
                    <Link href={`/admin/artworks/${encodeURIComponent(artwork.id)}/form`}>View in detail</Link>
                  </Button>
                }
              />
            ) : (
              <div>
                <Button size="sm" variant="secondary" asChild>
                  <Link href={`/admin/artworks/${encodeURIComponent(artwork.id)}/form`}>View in detail</Link>
                </Button>
              </div>
            )}
            <DeleteArtwork artwork={artwork} onDeleted={() => { onOpenChange(false); onChanged(); }} />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
