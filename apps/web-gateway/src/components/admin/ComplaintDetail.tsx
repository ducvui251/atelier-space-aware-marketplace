"use client";

import { usePortalContainer } from "@/components/ui/portal-container";
import * as React from "react";
import Link from "next/link";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { Complaint } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Field } from "@/components/admin/ArtworkReviewFields";
import { parseDbTime } from "@/components/admin/user-rows";
import { useApiResource } from "@/lib/client/hooks";
import { formatPrice } from "@/lib/utils";

type Person = { id: string; authUserId: string; fullName: string; email: string; role: string };

export type ComplaintDetailData = {
  complaint: Complaint & { createdAt?: string; evidenceUrl?: string };
  reporter: Person | null;
  buyer: Person | null;
  order: { id: string; buyerId: string; artworkId: string; status: string; totalAmount: number; currency: string; createdAt: string } | null;
  artwork: { id: string; title: string; imageUrl?: string; artist?: string; artistId?: string; creationMethod?: string; aiTool?: string; aiPrompt?: string; aiMetadataHit?: boolean; aiScore?: number; aiModel?: string; aiDetectionStatus?: string } | null;
  artist: { id: string; displayName: string; account: Person | null } | null;
  unavailable: string[];
};

const when = (value: string) => parseDbTime(value).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

function PartyCard({ title, person, fallback }: { title: string; person: Person | null; fallback?: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-4">
      <p className="eyebrow">{title}</p>
      {person ? (
        <div className="mt-3 flex flex-col gap-2.5">
          <Field label="Name">
            <Link href={`/admin/users/${person.id}`} className="font-medium underline underline-offset-2 hover:text-primary">{person.fullName}</Link>
          </Field>
          <Field label="Email">{person.email}</Field>
          <Field label="Account ID"><span className="break-all font-mono text-caption">{person.id}</span></Field>
        </div>
      ) : (
        <p className="mt-3 text-body-sm text-muted-foreground">{fallback ?? "Not available."}</p>
      )}
    </div>
  );
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

/** What the system found about the work an artist disputes, so the admin can judge the claim against the evidence. Plain text only. */
export function AiCheckCard({ complaint, artwork }: { complaint: ComplaintDetailData["complaint"]; artwork: ComplaintDetailData["artwork"] }) {
  const score = complaint.aiScore ?? artwork?.aiScore;
  const model = complaint.aiModel ?? artwork?.aiModel;
  return (
    <div className="mt-4 rounded-lg border border-border bg-muted/30 p-4">
      <p className="eyebrow">What the system found</p>
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <Field label="Declared by the artist"><span className="capitalize">{(artwork?.creationMethod ?? "human").replace("_", " ")}</span></Field>
        <Field label="Detector score">{score !== undefined ? `${percent(score)} likely AI-generated${model ? ` (${model})` : ""}` : "Not scanned"}</Field>
        <Field label="Marker in the file">{artwork?.aiMetadataHit ? "Yes, the file says it was made by an AI tool" : "None found"}</Field>
        <Field label="Current label"><span className="capitalize">{(artwork?.aiDetectionStatus ?? "none").replace("_", " ")}</span></Field>
      </div>
      <p className="mt-3 text-caption text-muted-foreground">Detectors are unreliable on paintings and on screenshots. The artist&apos;s statement and proof below matter more than the score.</p>
    </div>
  );
}

/** The complaint with everyone and everything it involves, as plain text only (a complaint may contain HTML). */
export function ComplaintDetailBody({ detail }: { detail: ComplaintDetailData }) {
  const { complaint, reporter, buyer, order, artwork, artist, unavailable } = detail;
  const missing = (name: string) => (unavailable.includes(name) ? "This couldn't be loaded right now." : undefined);
  const dispute = complaint.kind === "ai_flag_dispute";
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 pr-8">
        <h2 className="text-h3 font-medium text-foreground">{complaint.kind === "return" ? "Return requested" : order ? `Order ${order.id.slice(0, 8)}` : dispute ? "AI label disputed" : "Reported artwork"}</h2>
        <Badge variant={complaint.status === "open" ? "warning" : complaint.status === "resolved" ? "success" : "destructive"} className="capitalize">{complaint.status}</Badge>
      </div>
      {complaint.createdAt ? <p className="mt-0.5 text-caption text-muted-foreground">Filed {when(complaint.createdAt)}</p> : null}

      {dispute ? <p className="mt-4 text-caption font-medium text-muted-foreground">The artist&apos;s statement</p> : null}
      <p className={`${dispute ? "mt-1" : "mt-4"} whitespace-pre-wrap break-words rounded-md border border-border bg-surface px-4 py-3 text-body-sm text-foreground`}>{complaint.reason}</p>
      {complaint.evidenceUrl ? (
        <p className="mt-2 text-body-sm">
          <a href={complaint.evidenceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-primary">View the evidence</a>
        </p>
      ) : null}
      {complaint.resolutionNote ? <p className="mt-2 text-caption text-muted-foreground">Resolution note: {complaint.resolutionNote}</p> : null}
      {dispute ? <AiCheckCard complaint={complaint} artwork={artwork} /> : null}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <PartyCard title="Reported by" person={reporter} fallback={missing("people")} />
        {order ? <PartyCard title="Buyer" person={buyer} fallback={missing("people")} /> : null}
        <PartyCard title="Seller (artist)" person={artist?.account ?? null} fallback={artist ? `${artist.displayName} has no linked account.` : missing("artist") ?? missing("artwork")} />
        <div className="rounded-lg border border-border bg-muted/30 p-4">
          <p className="eyebrow">{order ? "Order" : "Artwork"}</p>
          <div className="mt-3 flex flex-col gap-2.5">
            {order ? (
              <>
                <Field label="Order ID"><span className="break-all font-mono text-caption">{order.id}</span></Field>
                <Field label="Total and status">
                  {formatPrice(order.totalAmount, order.currency)} · <span className="capitalize">{order.status}</span>
                </Field>
              </>
            ) : null}
            {artwork ? (
              <div className="flex items-center gap-3">
                <div className="relative size-12 shrink-0 overflow-hidden rounded bg-muted">
                  <ArtworkImage src={artwork.imageUrl ?? ""} alt={artwork.title} fill sizes="48px" className="object-cover" />
                </div>
                <div className="min-w-0">
                  <Link href={`/artworks/${artwork.id}`} target="_blank" className="block truncate text-body-sm font-medium underline underline-offset-2 hover:text-primary">{artwork.title}</Link>
                  <p className="text-caption text-muted-foreground">Artist ID <span className="font-mono">{artwork.artistId ?? "—"}</span></p>
                </div>
              </div>
            ) : (
              <p className="text-body-sm text-muted-foreground">{missing("artwork") ?? missing("order") ?? "Not available."}</p>
            )}
          </div>
        </div>
      </div>
      {unavailable.length > 0 ? <p className="mt-3 text-caption text-muted-foreground">Some details couldn&apos;t be loaded right now.</p> : null}
    </>
  );
}

/** Opens from a complaint row; the body loads on demand. `actions` (Resolve / Reject) is rendered under the details. */
export function ComplaintDetailModal({ complaintId, onClose, actions }: { complaintId: string | null; onClose: () => void; actions?: React.ReactNode }) {
  const portalContainer = usePortalContainer(); // dialogs open inside the themed workspace
  const { data, loading, error } = useApiResource<ComplaintDetailData>(complaintId ? `/api/admin/complaints/${encodeURIComponent(complaintId)}` : null);
  return (
    <DialogPrimitive.Root open={complaintId !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal container={portalContainer}>
        <DialogPrimitive.Overlay className="modal-overlay fixed inset-0 z-50 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[min(94vw,720px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface p-6 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0">
          <DialogPrimitive.Title className="sr-only">Complaint details</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Who reported this, and the order, buyer, artwork and artist involved</DialogPrimitive.Description>
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
          {loading ? (
            <div className="flex flex-col gap-3"><Skeleton className="h-6 w-48" /><Skeleton className="h-20 w-full" /><Skeleton className="h-40 w-full" /></div>
          ) : error || !data ? (
            <p className="text-body-sm text-destructive-foreground">Couldn&apos;t load this complaint{error ? `: ${error}` : ""}.</p>
          ) : (
            <>
              <ComplaintDetailBody detail={data} />
              {actions ? <div className="mt-5 border-t border-border pt-4">{actions}</div> : null}
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
