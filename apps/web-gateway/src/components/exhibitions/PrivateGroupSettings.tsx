"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Clock, LogOut, Minus, X } from "lucide-react";
import type { Artist, Exhibition, ExhibitionMember } from "@atelier/contracts";
import { PRIVATE_GROUP_MAX_MEMBERS } from "@atelier/contracts";
import { apiFetch, ApiError } from "@/lib/client/api";
import { useApiResource } from "@/lib/client/hooks";
import { canOpenRoom, memberStatusView, seatLabel, seatsUsed } from "@/lib/private-group-ui";
import { Button } from "@/components/ui/button";
import { useLiveExhibition } from "./use-live-exhibition";

const ICONS = { clock: Clock, check: Check, x: X, minus: Minus, "log-out": LogOut };

export type MemberRow = ExhibitionMember & { displayName?: string };
export interface Candidate { id: string; displayName: string }

/** Hook-free view of the group's seats, so it can be rendered for tests. */
export function PrivateGroupMembersView({ members, candidates, search, onSearch, canInvite, busy, error, onInvite, onRemove }: {
  members: MemberRow[];
  candidates: Candidate[];
  search: string;
  onSearch: (value: string) => void;
  canInvite: boolean;
  busy: boolean;
  error: string | null;
  onInvite: (artistId: string) => void;
  onRemove: (artistId: string) => void;
}) {
  const used = seatsUsed(members);
  const active = members.filter(member => member.status === "invited" || member.status === "accepted");
  const past = members.filter(member => member.status !== "invited" && member.status !== "accepted");
  const nameOf = (member: MemberRow) => member.displayName ?? "An Atelier artist";
  return (
    <section aria-labelledby="private-group-members" className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="private-group-members" className="text-body-sm font-medium text-foreground">Members</h3>
        <p className="text-caption text-muted-foreground">{seatLabel(used)}</p>
      </div>
      <ul className="grid gap-1.5">
        {active.length === 0 ? <li className="text-body-sm text-muted-foreground">No one has been invited yet.</li> : null}
        {active.map(member => {
          const view = memberStatusView(member.status);
          const Icon = ICONS[view.icon];
          return (
            <li key={member.artistId} className="flex items-center gap-2 rounded-md border border-border px-3 py-1">
              <span className="min-w-0 flex-1 truncate text-body-sm text-foreground" title={nameOf(member)}>{nameOf(member)}</span>
              <span className="inline-flex items-center gap-1 text-caption text-muted-foreground"><Icon aria-hidden className="size-3.5" />{view.label}</span>
              <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={busy} aria-label={member.status === "invited" ? `Withdraw invitation to ${nameOf(member)}` : `Remove ${nameOf(member)}`} onClick={() => onRemove(member.artistId)}>
                {member.status === "invited" ? "Withdraw" : "Remove"}
              </Button>
            </li>
          );
        })}
        {past.map(member => {
          const view = memberStatusView(member.status);
          const Icon = ICONS[view.icon];
          return (
            <li key={member.artistId} className="flex items-center gap-2 px-3 py-1 text-muted-foreground">
              <span className="min-w-0 flex-1 truncate text-body-sm">{nameOf(member)}</span>
              <span className="inline-flex items-center gap-1 text-caption"><Icon aria-hidden className="size-3.5" />{view.label}</span>
            </li>
          );
        })}
      </ul>
      {canInvite ? (
        <div className="grid gap-2">
          <label className="grid gap-1.5 text-body-sm">
            Invite an artist
            <input value={search} onChange={event => onSearch(event.target.value)} placeholder="Search by name" className="min-h-11 rounded-md border border-border bg-surface px-3" />
          </label>
          {search.trim() ? (
            <ul className="grid gap-1">
              {candidates.length === 0 ? <li className="text-body-sm text-muted-foreground">No verified artist matches that name.</li> : null}
              {candidates.map(candidate => (
                <li key={candidate.id}>
                  <Button type="button" variant="outline" className="min-h-11 w-full justify-start" disabled={busy} onClick={() => onInvite(candidate.id)}>Invite {candidate.displayName}</Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <p className="text-body-sm text-muted-foreground">All {PRIVATE_GROUP_MAX_MEMBERS} seats are in use. Withdraw an invitation or remove a member to invite someone else.</p>
      )}
      {error ? <p role="alert" className="text-body-sm text-destructive-foreground">{error}</p> : null}
    </section>
  );
}

export function PrivateGroupOpenHint({ accepted }: { accepted: number }) {
  return (
    <p role="status" className="flex items-start gap-2 rounded-md border border-border p-3 text-body-sm text-muted-foreground">
      {canOpenRoom(accepted) ? <Check aria-hidden className="mt-0.5 size-4 shrink-0" /> : <Clock aria-hidden className="mt-0.5 size-4 shrink-0" />}
      {canOpenRoom(accepted)
        ? "Ready. Use Publish to open the exhibition for your members, or for everyone."
        : "Invite at least one artist and wait for them to accept before you can open the exhibition."}
    </p>
  );
}

const REASONS = [
  { value: "UNSUITABLE_POSITION", label: "Unsuitable position" },
  { value: "UNSUITABLE_ARTWORK", label: "Unsuitable artwork" },
] as const;

/** Lets the host take down any artwork in the room, with a reason the artist is told about. */
export function PrivateGroupContributionsView({ items, busy, error, onRemove }: {
  items: { placementId: string; title: string }[];
  busy: boolean;
  error: string | null;
  onRemove: (placementId: string, reasonCode: string, note: string) => void;
}) {
  const [placementId, setPlacementId] = React.useState("");
  const [reasonCode, setReasonCode] = React.useState<string>(REASONS[0].value);
  const [note, setNote] = React.useState("");
  return (
    <section aria-labelledby="private-group-contributions" className="grid gap-2">
      <h3 id="private-group-contributions" className="text-body-sm font-medium text-foreground">Artworks in the room</h3>
      {items.length === 0 ? <p className="text-body-sm text-muted-foreground">No artworks have been added yet.</p> : (
        <>
          <label className="grid gap-1 text-body-sm">Artwork
            <select className="min-h-11 rounded-md border border-border bg-surface px-2" value={placementId} onChange={event => setPlacementId(event.target.value)}>
              <option value="">Choose an artwork to take down</option>
              {items.map(item => <option key={item.placementId} value={item.placementId}>{item.title}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-body-sm">Reason
            <select className="min-h-11 rounded-md border border-border bg-surface px-2" value={reasonCode} onChange={event => setReasonCode(event.target.value)}>
              {REASONS.map(reason => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-body-sm">Note to the artist
            <textarea className="rounded-md border border-border bg-surface p-2" maxLength={2000} value={note} onChange={event => setNote(event.target.value)} />
          </label>
          <Button type="button" variant="outline" className="min-h-11" disabled={busy || !placementId} onClick={() => { onRemove(placementId, reasonCode, note); setPlacementId(""); setNote(""); }}>Take down artwork</Button>
        </>
      )}
      {error ? <p role="alert" className="text-body-sm text-destructive-foreground">{error}</p> : null}
    </section>
  );
}

/** The host's panel in the editor for a private group exhibition. */
export function PrivateGroupSettings({ exhibition }: { exhibition: Exhibition }) {
  const members = useApiResource<{ items: MemberRow[] }>(`/api/exhibitions/${exhibition.id}/members`);
  const artists = useApiResource<{ items: Artist[] }>("/api/artists");
  const { snapshot } = useLiveExhibition(exhibition.id, true, { status: exhibition.status, placements: [], placedArtworks: [] });
  const [search, setSearch] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const rows = members.data?.items ?? [];
  const taken = new Set([exhibition.creatorId, ...rows.filter(row => row.status === "invited" || row.status === "accepted").map(row => row.artistId)]);
  const needle = search.trim().toLowerCase();
  const candidates = needle
    ? (artists.data?.items ?? []).filter(artist => !taken.has(artist.id) && artist.displayName.toLowerCase().includes(needle)).slice(0, 6).map(artist => ({ id: artist.id, displayName: artist.displayName }))
    : [];

  async function run(work: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await work(); members.refresh(); }
    catch (cause) { setError(cause instanceof ApiError || cause instanceof Error ? cause.message : "Something went wrong. Please try again."); }
    finally { setBusy(false); }
  }

  return (
    <div className="grid gap-5 p-4">
      <div>
        <h2 className="font-medium text-foreground">Group exhibition</h2>
        <p className="mt-1 text-caption text-muted-foreground">You host this exhibition. Invited artists add their own artworks once you open it for members.</p>
      </div>
      <PrivateGroupOpenHint accepted={rows.filter(row => row.status === "accepted").length} />
      <PrivateGroupMembersView
        members={rows}
        candidates={candidates}
        search={search}
        onSearch={setSearch}
        canInvite={seatsUsed(rows) < PRIVATE_GROUP_MAX_MEMBERS}
        busy={busy}
        error={error}
        onInvite={artistId => void run(async () => { await apiFetch(`/api/exhibitions/${exhibition.id}/members`, { method: "POST", body: JSON.stringify({ artistId }) }); setSearch(""); })}
        onRemove={artistId => void run(() => apiFetch(`/api/exhibitions/${exhibition.id}/members/${encodeURIComponent(artistId)}`, { method: "DELETE" }))}
      />
      <Button asChild variant="outline" className="min-h-11"><Link href={`/exhibitions/contribute/${exhibition.id}`}>Add my own artworks</Link></Button>
      <PrivateGroupContributionsView
        items={snapshot.placedArtworks.map(({ placement, artwork }) => ({ placementId: placement.id, title: `${artwork.title} · ${artwork.artist}` }))}
        busy={busy}
        error={null}
        onRemove={(placementId, reasonCode, note) => void run(() => apiFetch(`/api/exhibitions/${exhibition.id}/contributions`, { method: "POST", body: JSON.stringify({ action: "remove", placementId, reasonCode, note: note.trim() || undefined }) }))}
      />
      <p className="text-caption text-muted-foreground">The gallery layout locks when you first open the exhibition.</p>
    </div>
  );
}
