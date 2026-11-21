"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import * as React from "react";
import { UserCheck } from "lucide-react";
import { AdminFitPage, AdminScroll } from "@/components/admin/AdminFit";
import { RequireRole } from "@/components/auth/RequireRole";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ReviewRow } from "@/components/admin/ReviewRow";
import { useApiResource } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import { resubmissionNote } from "@/lib/artist-resubmission";
import type { Artist } from "@/types";

function PendingArtistsQueue() {
  const { data, loading, error, refresh } = useApiResource<{ artists: Artist[]; artworks: unknown[] }>("/api/admin/verification-queue");
  // A decided artist leaves the list at once; the server already waited for the read model, this just covers a slow catch-up.
  const [decided, setDecided] = React.useState<string[]>([]);
  const pendingArtists = (data?.artists ?? []).filter((artist) => !decided.includes(artist.id));

  async function reviewArtist(id: string, status: "verified" | "rejected", note?: string) {
    await apiFetch(`/api/admin/artists/${encodeURIComponent(id)}/review`, { method: "POST", body: JSON.stringify({ status, note }) });
    setDecided((current) => [...current, id]);
    refresh();
  }

  return (
    <>
      <AdminPageTitle>Artists pending review {loading ? "" : `(${pendingArtists.length})`}</AdminPageTitle>

      <AdminScroll className="mt-4">
      {error ? (
        <div className="flex items-center justify-between gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">
          <span>Couldn&apos;t load the queue: {error}</span>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : loading ? (
        <div className="flex flex-col gap-3">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-lg" />
          ))}
        </div>
      ) : pendingArtists.length === 0 ? (
        <div>
          <EmptyState icon={UserCheck} title="No artists pending review" description="New artist signups will show up here." />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {pendingArtists.map((artist) => (
            <ReviewRow
              key={artist.id}
              title={artist.displayName}
              subtitle={`${artist.location} · ${artist.nationality}`}
              imageUrl={artist.imageUrl}
              note={resubmissionNote(artist)}
              onApprove={() => reviewArtist(artist.id, "verified")}
              onReject={(reason) => reviewArtist(artist.id, "rejected", reason)}
            />
          ))}
        </div>
      )}
      </AdminScroll>
    </>
  );
}

export default function PendingArtistsPage() {
  return (
    <AdminFitPage>
      <RequireRole role="admin">
        <PendingArtistsQueue />
      </RequireRole>
    </AdminFitPage>
  );
}
