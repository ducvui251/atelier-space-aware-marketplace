"use client";

import * as React from "react";
import Link from "next/link";
import { Check, MailOpen } from "lucide-react";
import type { Exhibition } from "@atelier/contracts";
import { ApiError, apiFetch } from "@/lib/client/api";
import { useApiResource } from "@/lib/client/hooks";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

export interface InvitationItem { exhibition: Pick<Exhibition, "id" | "title" | "description">; hostName: string }
export type Answered = Record<string, "accepted" | "declined">;

/** Hook-free list of the private group exhibitions an artist has been invited to. */
export function InvitationListView({ items, answered, busyId, error, onRespond, hideManageLink }: {
  items: InvitationItem[];
  answered: Answered;
  busyId: string | null;
  error: string | null;
  onRespond: (exhibitionId: string, accept: boolean) => void;
  /** Set when the list already sits on the exhibitions page, so a link back to it would be pointless. */
  hideManageLink?: boolean;
}) {
  if (items.length === 0) {
    return <EmptyState icon={MailOpen} title="No invitations right now" description="When an artist invites you to a group exhibition, it will show up here and in your notifications." />;
  }
  return (
    <div className="grid gap-4">
      <ul className="grid gap-3">
        {items.map(({ exhibition, hostName }) => {
          const result = answered[exhibition.id];
          return (
            <li key={exhibition.id} className="rounded-lg border border-border bg-surface p-5">
              <h2 className="font-display text-h3 text-foreground">{exhibition.title}</h2>
              <p className="mt-1 text-body-sm text-muted-foreground">Hosted by {hostName}</p>
              {exhibition.description ? <p className="mt-2 line-clamp-3 text-body-sm text-muted-foreground">{exhibition.description}</p> : null}
              {result ? (
                <p role="status" className="mt-4 flex items-center gap-2 text-body-sm text-foreground">
                  <Check aria-hidden className="size-4" />
                  {result === "accepted" ? "You joined this exhibition. Add your artworks once the host opens it." : "You declined this invitation."}
                </p>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button type="button" className="min-h-11" disabled={busyId !== null} aria-label={`Accept the invitation to ${exhibition.title}`} onClick={() => onRespond(exhibition.id, true)}>Accept</Button>
                  <Button type="button" variant="outline" className="min-h-11" disabled={busyId !== null} aria-label={`Decline the invitation to ${exhibition.title}`} onClick={() => onRespond(exhibition.id, false)}>Decline</Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error ? <p role="alert" className="text-body-sm text-destructive-foreground">{error}</p> : null}
      {!hideManageLink && Object.values(answered).includes("accepted") ? <Link href="/exhibitions/manage" className="focus-ring w-fit rounded text-body-sm underline underline-offset-2">Go to your exhibitions</Link> : null}
    </div>
  );
}

/** `onAnswered` is called after an answer is saved, so a screen that shows a count of open invitations can refresh it. */
export function InvitationList({ onAnswered }: { onAnswered?: () => void } = {}) {
  const { data, loading, error: loadError, refresh } = useApiResource<{ items: InvitationItem[] }>("/api/exhibitions/invitations");
  const [answered, setAnswered] = React.useState<Answered>({});
  const [kept, setKept] = React.useState<InvitationItem[]>([]);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // An answered invitation stays on screen with its result until the page is reloaded.
  const items = [...(data?.items ?? []), ...kept.filter(item => !(data?.items ?? []).some(current => current.exhibition.id === item.exhibition.id))];

  async function respond(exhibitionId: string, accept: boolean) {
    setBusyId(exhibitionId); setError(null);
    try {
      const recorded = await apiFetch<{ status: string }>(`/api/exhibitions/${encodeURIComponent(exhibitionId)}/members/respond`, { method: "POST", body: JSON.stringify({ accept }) });
      const item = items.find(entry => entry.exhibition.id === exhibitionId);
      if (item) setKept(current => [...current.filter(entry => entry.exhibition.id !== exhibitionId), item]);
      setAnswered(current => ({ ...current, [exhibitionId]: recorded.status === "accepted" ? "accepted" : "declined" }));
      refresh();
      onAnswered?.();
    } catch (cause) {
      setError(cause instanceof ApiError || cause instanceof Error ? cause.message : "Could not send your answer. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <div className="grid gap-3">{[0, 1].map(key => <Skeleton key={key} className="h-32 rounded-lg" />)}</div>;
  if (loadError) return <p role="alert" className="text-body-sm text-destructive-foreground">Couldn&apos;t load your invitations: {loadError}</p>;
  return <InvitationListView items={items} answered={answered} busyId={busyId} error={error} onRespond={(id, accept) => void respond(id, accept)} hideManageLink={Boolean(onAnswered)} />;
}
