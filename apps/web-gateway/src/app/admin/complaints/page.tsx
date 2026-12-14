"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import * as React from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, Flag, Sparkles, Undo2 } from "lucide-react";
import { AdminFitPage, AdminScroll } from "@/components/admin/AdminFit";
import { RequireRole } from "@/components/auth/RequireRole";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useApiResource } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import type { Complaint } from "@/types";
import { FilterSelect } from "@/components/ui/filter-select";
import { complaintCopy } from "@/lib/complaint-copy";
import { ComplaintDetailModal, type ComplaintDetailData } from "@/components/admin/ComplaintDetail";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";

const STATUS_OPTIONS = ["all", "open", "resolved", "rejected"] as const;
type StatusOption = (typeof STATUS_OPTIONS)[number];

function isStatusOption(value: string | null): value is StatusOption {
  return value !== null && (STATUS_OPTIONS as readonly string[]).includes(value);
}

/** Resolution note + Resolve / Reject for an open complaint; used by the row and by the details popup. */
function ComplaintActions({ complaint, onChanged }: { complaint: Complaint; onChanged: () => void }) {
  const [note, setNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function resolve(status: "resolved" | "rejected") {
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/complaints/${encodeURIComponent(complaint.id)}/resolve`, {
        method: "POST",
        body: JSON.stringify({ status, note: note.trim() || undefined }),
      });
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That didn't work. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (complaint.status !== "open") return null;
  const copy = complaintCopy(complaint.kind);
  const dispute = complaint.kind === "ai_flag_dispute";
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Resolution note" className="h-9 min-w-[200px] max-w-xs flex-1" />
        <Button size="sm" disabled={submitting} onClick={() => resolve("resolved")}>
          {submitting ? "Saving…" : copy.approve}
        </Button>
        <Button size="sm" variant="outline" className={dispute ? undefined : "text-destructive-foreground"} disabled={submitting} onClick={() => resolve("rejected")}>
          {copy.reject}
        </Button>
      </div>
      {copy.hint ? <p className="text-caption text-muted-foreground">{copy.hint}</p> : null}
      {error ? <p role="alert" className="text-caption text-destructive-foreground">{error}</p> : null}
    </div>
  );
}

function ComplaintRow({ complaint, onChanged, onOpen }: { complaint: Complaint; onChanged: () => void; onOpen: () => void }) {
  // The detail already resolves order -> artwork, so one request shows which work (and so which order) this is about.
  const { data: detail } = useApiResource<ComplaintDetailData>(`/api/admin/complaints/${encodeURIComponent(complaint.id)}`);
  const artwork = detail?.artwork ?? null;
  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <button type="button" onClick={onOpen} className="focus-ring flex w-full items-start gap-4 rounded-md text-left" aria-label="Open complaint details">
        <div className="relative size-14 shrink-0 overflow-hidden rounded bg-muted">
          <ArtworkImage src={artwork?.imageUrl ?? ""} alt={artwork?.title ?? ""} fill sizes="56px" className="object-cover" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              {complaint.kind === "return" ? (
                <p className="flex items-center gap-1.5 truncate text-body font-medium text-foreground">
                  <Undo2 className="size-4 shrink-0 text-warning-foreground" />
                  Return requested{complaint.orderId ? ` · Order ${complaint.orderId}` : ""}
                </p>
              ) : complaint.orderId ? (
                <p className="truncate text-body font-medium text-foreground">Order {complaint.orderId}</p>
              ) : complaint.kind === "ai_flag_dispute" ? (
                <p className="flex items-center gap-1.5 text-body font-medium text-foreground">
                  <Sparkles className="size-4 text-warning-foreground" />
                  AI label disputed
                </p>
              ) : (
                <p className="flex items-center gap-1.5 text-body font-medium text-foreground">
                  <Flag className="size-4 text-warning-foreground" />
                  Reported artwork
                </p>
              )}
              {artwork ? <p className="truncate text-caption text-muted-foreground">{artwork.title}{artwork.artist ? ` · ${artwork.artist}` : ""}</p> : null}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-caption text-muted-foreground underline underline-offset-2">Details</span>
              <Badge variant={complaint.status === "open" ? "warning" : complaint.status === "resolved" ? "success" : "destructive"} className="capitalize">
                {complaint.status}
              </Badge>
            </div>
          </div>
          <p className="mt-3 line-clamp-3 break-words text-body-sm text-foreground">{complaint.reason}</p>
          {complaint.resolutionNote ? <p className="mt-2 text-caption text-muted-foreground">Resolution note: {complaint.resolutionNote}</p> : null}
        </div>
      </button>
      {complaint.status === "open" ? (
        <div className="mt-4">
          <ComplaintActions complaint={complaint} onChanged={onChanged} />
        </div>
      ) : null}
    </div>
  );
}

function ComplaintsQueue() {
  const searchParams = useSearchParams();
  const initialStatus = isStatusOption(searchParams.get("status")) ? (searchParams.get("status") as StatusOption) : "all";
  const [status, setStatus] = React.useState<StatusOption>(initialStatus);

  const { data, loading, error, refresh } = useApiResource<{ items: Complaint[]; total: number }>("/api/admin/complaints");
  const complaints = (data?.items ?? []).filter((complaint) => status === "all" || complaint.status === status);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const open = (data?.items ?? []).find((complaint) => complaint.id === openId) ?? null;

  return (
    <>
      <AdminPageTitle>Complaints</AdminPageTitle>
      <div className="flex justify-end">
        <FilterSelect
          compact
          capitalize
          ariaLabel="Filter by status"
          value={status}
          options={STATUS_OPTIONS.map((option) => ({ value: option, label: option === "all" ? "All statuses" : option }))}
          onChange={setStatus}
        />
      </div>

      <AdminScroll className="mt-4">
        {loading ? (
          <div className="flex flex-col gap-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-24 w-full rounded-lg" />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={AlertTriangle}
            title="Couldn't load complaints"
            description={error}
            action={
              <Button variant="outline" onClick={refresh}>
                Retry
              </Button>
            }
          />
        ) : complaints.length === 0 ? (
          <EmptyState icon={AlertTriangle} title="No complaints" description="Complaints from buyers will show up here." />
        ) : (
          <div className="flex flex-col gap-4">
            {complaints.map((complaint) => (
              <ComplaintRow key={complaint.id} complaint={complaint} onChanged={refresh} onOpen={() => setOpenId(complaint.id)} />
            ))}
          </div>
        )}
      </AdminScroll>

      <ComplaintDetailModal
        complaintId={openId}
        onClose={() => setOpenId(null)}
        actions={open && open.status === "open" ? <ComplaintActions complaint={open} onChanged={() => { setOpenId(null); refresh(); }} /> : undefined}
      />
    </>
  );
}

export default function AdminComplaintsPage() {
  return (
    <AdminFitPage>
      <RequireRole role="admin">
        <Suspense fallback={null}>
          <ComplaintsQueue />
        </Suspense>
      </RequireRole>
    </AdminFitPage>
  );
}
