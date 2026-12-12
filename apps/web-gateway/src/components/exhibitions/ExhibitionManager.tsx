"use client";
import * as Dialog from "@radix-ui/react-dialog";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Plus, RefreshCw, Trash2 } from "lucide-react";
import { EXHIBITION_BUILDER_ROOM_TEMPLATE_ID, isGroupExhibition, type Exhibition } from "@atelier/contracts";
import { ApiError, apiFetch } from "@/lib/client/api";
import { useAuth, useApiResource } from "@/lib/client/hooks";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedSwitch } from "@/components/ui/segmented-switch";
import { Badge } from "@/components/ui/badge";
import { FilterSelect } from "@/components/ui/filter-select";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/discovery/SearchInput";
import { EXHIBITION_STATUS_FILTERS, exhibitionStatusLabel as statusFilterLabel } from "@/lib/admin-exhibitions";
import { DEFAULT_MANAGE_FILTERS, filterManaged, pageOf, type ManagedExhibition, type ManageFilters } from "@/lib/manage-exhibitions";
import { Skeleton } from "@/components/ui/skeleton";
import { useRef, useState } from "react";
import { createDefaultScene } from "../exhibition-editor/editor-state";
import { ExhibitionMusicButton } from "@/components/admin/ExhibitionMusicButton";
import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import { AdminListHeader, AdminScroll, LIST_PANEL } from "@/components/admin/AdminFit";
import { ExhibitionThumb } from "@/components/exhibitions/ExhibitionThumb";
import { InvitationList } from "@/components/exhibitions/InvitationList";
import { aiFillModeFor, canSetMusic, exhibitionEditHref, exhibitionStatusLabel, exhibitionTypeLabel } from "@/lib/private-group-ui";
import { CreateExhibitionChoice, type NewExhibitionContent, type NewExhibitionType } from "./CreateExhibitionChoice";

/** One column template for the header and every row, so the columns line up. */
const COLS = "lg:grid-cols-[56px_minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,.7fr)_120px_390px]";

function statusClass(status: Exhibition["status"]) {
  if (status === "published") return "border-success/30 bg-success-soft text-success-foreground";
  if (status === "archived") return "border-border bg-muted text-muted-foreground";
  return "border-warning/30 bg-warning-soft text-warning-foreground";
}

/** The day only: the time part of the stored timestamp is not in a format every browser parses. */
const editedOn = (stamp: string) => new Date(`${stamp.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function ExhibitionManager() {
  const router = useRouter();
  const { currentUser } = useAuth();
  const [choosingType, setChoosingType] = useState(false);
  const [pendingType, setPendingType] = useState<NewExhibitionType | null>(null);
  const creatingRef = useRef(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  async function createDraft(type: NewExhibitionType = "individual", content: NewExhibitionContent = "regular") {
    if (creatingRef.current) return;
    const fillMode = content === "ai" ? aiFillModeFor(type) : null;
    if (content === "ai" && !fillMode) return; // a private group can't be an AI exhibition
    creatingRef.current = true;
    setCreating(true);
    setCreateError(null);
    try {
      const label = type === "individual" ? "exhibition" : "group exhibition";
      const exhibition = await apiFetch<Exhibition>("/api/exhibitions", {
        method: "POST",
        body: JSON.stringify({ type, ...(fillMode ? { contentKind: "ai", fillMode } : {}), title: `Untitled ${fillMode ? "AI " : ""}${label}`, slug: `draft-${crypto.randomUUID()}`, roomTemplateId: EXHIBITION_BUILDER_ROOM_TEMPLATE_ID, scene: createDefaultScene() }),
      });
      router.push(`/exhibitions/manage/${encodeURIComponent(exhibition.id)}`);
    } catch (error) {
      setCreateError(error instanceof ApiError ? error.message : "Could not create exhibition. Please try again.");
      creatingRef.current = false;
      setCreating(false);
    }
  }

  const { data, loading, error, refresh } = useApiResource<{ items: ManagedExhibition[]; total: number }>("/api/exhibitions");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Artists get their own rooms and the group ones on separate tabs; an admin keeps one list.
  const isArtist = currentUser?.role === "artist";
  const [tab, setTab] = useState<"own" | "group">("own");
  const all = data?.items ?? [];
  const groups = all.filter(exhibition => isGroupExhibition(exhibition.type));
  const own = all.filter(exhibition => !isGroupExhibition(exhibition.type));
  const listed = !isArtist ? all : tab === "group" ? groups : own;
  const [filters, setFilters] = useState<ManageFilters>(DEFAULT_MANAGE_FILTERS);
  const [page, setPage] = useState(1);
  // The role filter belongs to the group tab; elsewhere it is ignored.
  const showRole = isArtist && tab === "group";
  const matching = filterManaged(listed, showRole ? filters : { ...filters, role: "all" }, currentUser?.artistId);
  const paged = pageOf(matching, page);
  const exhibitions = paged.items;
  function changeFilters(patch: Partial<ManageFilters>) {
    setFilters(current => ({ ...current, ...patch }));
    setPage(1);
  }
  const [showInvitations, setShowInvitations] = useState(false);
  const invitationResource = useApiResource<{ items: { exhibition: { id: string; title: string }; hostName: string }[] }>(isArtist ? "/api/exhibitions/invitations" : null);
  const refreshInvitations = invitationResource.refresh;
  const invitations = isArtist ? invitationResource.data?.items ?? [] : [];
  const invitationCount = invitations.length; // red count on the Invitations button, like the bell's unread count
  const pending = tab === "group" ? invitations : [];

  async function deleteExhibition(exhibition: Exhibition) {
    if (!window.confirm(`Permanently delete “${exhibition.title}” and all of its artwork placements? This cannot be undone.`)) return;
    setDeletingId(exhibition.id);
    setDeleteError(null);
    try {
      await apiFetch(`/api/exhibitions/${encodeURIComponent(exhibition.id)}`, { method: "DELETE" });
      refresh();
    } catch (error) {
      setDeleteError(error instanceof ApiError ? error.message : "Couldn’t delete this exhibition.");
    } finally {
      setDeletingId(null);
    }
  }

  async function leaveGroup(exhibition: Exhibition) {
    if (!currentUser?.artistId || !window.confirm(`Leave “${exhibition.title}”? Your artworks in this exhibition will be taken down.`)) return;
    setDeletingId(exhibition.id);
    setDeleteError(null);
    try {
      await apiFetch(`/api/exhibitions/${encodeURIComponent(exhibition.id)}/members/${encodeURIComponent(currentUser.artistId)}`, { method: "DELETE" });
      refresh();
    } catch (error) {
      setDeleteError(error instanceof ApiError ? error.message : "Couldn’t leave this group.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <>
      <AdminPageTitle>Exhibitions</AdminPageTitle>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm text-muted-foreground">{matching.length === listed.length ? "" : `${matching.length} of `}{listed.length} exhibition{listed.length === 1 ? "" : "s"} · open one to edit it</p>
        <div className="flex flex-wrap gap-2">
          {currentUser?.role === "artist" ? (
            <Button type="button" variant="outline" className="relative min-h-11" aria-haspopup="dialog" aria-label={invitationCount ? `Invitations, ${invitationCount} new` : "Invitations"} onClick={() => { refreshInvitations(); setShowInvitations(true); }}>
              Invitations
              {invitationCount ? (
                <span data-testid="invitations-badge" className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-semibold leading-none text-primary-foreground">
                  {invitationCount > 9 ? "9+" : invitationCount}
                </span>
              ) : null}
            </Button>
          ) : null}
          <Button disabled={creating} onClick={() => setChoosingType(true)}><Plus className="size-4" /> {creating ? "Creating?" : "New exhibition"}</Button>
        </div>
      </div>

      {error ? (
        <div className="mt-4 flex shrink-0 flex-col gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>Couldn&apos;t load exhibitions: {error}</span>
          <Button size="sm" variant="outline" onClick={refresh}><RefreshCw className="size-3.5" /> Retry</Button>
        </div>
      ) : null}

      {isArtist ? (
        <SegmentedSwitch
          className="mt-4 shrink-0"
          label="Exhibition lists"
          value={tab}
          onChange={next => { setTab(next); setPage(1); }}
          options={[{ value: "own", label: "Your exhibitions", badge: own.length }, { value: "group", label: "Group exhibitions", badge: groups.length + invitations.length }]}
        />
      ) : null}

      <div className="mt-4 flex shrink-0 flex-wrap items-center gap-3">
        <SearchInput id="manage-exhibition-search" className="w-full sm:w-64" placeholder="Title or address…" ariaLabel="Search exhibitions" onChange={text => changeFilters({ text })} />
        <FilterSelect compact ariaLabel="Content" value={filters.content} onChange={content => changeFilters({ content })} options={[{ value: "all", label: "All content" }, { value: "regular", label: "Regular" }, { value: "ai", label: "AI" }]} />
        <FilterSelect compact ariaLabel="Status" value={filters.status} onChange={status => changeFilters({ status })} options={EXHIBITION_STATUS_FILTERS.map(option => ({ value: option, label: option === "all" ? "All statuses" : statusFilterLabel(option) }))} />
        {showRole ? <FilterSelect compact ariaLabel="Your role" value={filters.role} onChange={role => changeFilters({ role })} options={[{ value: "all", label: "Any role" }, { value: "hosting", label: "Hosting" }, { value: "joined", label: "Joined" }, { value: "open", label: "Open to join" }]} /> : null}
        <FilterSelect compact ariaLabel="Sort" value={filters.sort} onChange={sort => changeFilters({ sort })} options={[{ value: "newest", label: "Last edited" }, { value: "oldest", label: "Oldest edited" }, { value: "title", label: "Title A–Z" }]} />
      </div>

      <AdminScroll className={`mt-4 ${LIST_PANEL}`}>
        {pending.length ? (
          <ul aria-label="Invitations">
            {pending.map(({ exhibition, hostName }) => (
              <li key={exhibition.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
                <p className="min-w-0 truncate text-body-sm text-foreground"><span className="font-medium">{exhibition.title}</span> <span className="text-muted-foreground">· {hostName} invited you</span></p>
                <Button type="button" size="sm" variant="outline" onClick={() => setShowInvitations(true)}>Respond</Button>
              </li>
            ))}
          </ul>
        ) : null}
        {loading ? (
          <div className="flex flex-col gap-2 p-4">
            {[0, 1, 2, 3].map((key) => <Skeleton key={key} className="h-14 rounded-md" />)}
          </div>
        ) : exhibitions.length ? (
          <>
            <AdminListHeader className={`lg:grid ${COLS}`} labels={[[""], ["Exhibition"], ["Type"], ["Works"], ["Status"], ["Actions", "right"]]} />
            <ul>
              {exhibitions.map((exhibition) => (
                <li key={exhibition.id} className={`grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-b border-border px-4 py-3 last:border-b-0 ${COLS}`}>
                  <ExhibitionThumb artworkId={exhibition.previewArtworkId} title={exhibition.title} className="size-14" />
                  <div className="min-w-0">
                    <p className="flex min-w-0 items-center gap-2 text-body-sm font-medium text-foreground">
                      <span className="truncate">{exhibition.title}</span>
                      {exhibition.contentKind === "ai" ? <Badge variant="outline">AI</Badge> : null}
                    </p>
                    <p className="truncate text-caption text-muted-foreground">/exhibitions/{exhibition.slug}<span className="lg:hidden"> · {exhibitionTypeLabel(exhibition.type)} · {exhibition.artworkCount} {exhibition.artworkCount === 1 ? "artwork" : "artworks"}</span></p>
                    {exhibition.updatedAt ? <p className="text-caption text-muted-foreground">Edited {editedOn(exhibition.updatedAt)}</p> : null}
                  </div>
                  <p className="hidden truncate text-body-sm text-muted-foreground lg:block">{exhibitionTypeLabel(exhibition.type)}</p>
                  <p className="hidden text-body-sm text-muted-foreground lg:block">{exhibition.artworkCount} {exhibition.artworkCount === 1 ? "artwork" : "artworks"}</p>
                  <span className={`hidden w-fit rounded-full border px-2.5 py-1 text-caption capitalize lg:inline-flex ${statusClass(exhibition.status)}`}>
                    {exhibitionStatusLabel(exhibition)}
                  </span>
                  <div className="col-span-2 flex flex-wrap items-center justify-end gap-2 lg:col-span-1">
                    <span className={`mr-auto rounded-full border px-2.5 py-1 text-caption capitalize lg:hidden ${statusClass(exhibition.status)}`}>
                      {exhibitionStatusLabel(exhibition)}
                    </span>
                    {["artists", "published"].includes(exhibition.status) ? (
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/exhibitions/${exhibition.slug}`} target="_blank"><ArrowUpRight className="size-3.5" /> View</Link>
                      </Button>
                    ) : null}
                    {canSetMusic(exhibition, { role: currentUser?.role, artistId: currentUser?.artistId }) ? <ExhibitionMusicButton exhibition={exhibition} variant="outline" onChanged={refresh} /> : null}
                    <Button asChild size="sm" variant="outline"><Link href={exhibitionEditHref(exhibition, { role: currentUser?.role, artistId: currentUser?.artistId })}>Edit</Link></Button>
                    {currentUser?.role === "admin" || exhibition.creatorId === currentUser?.artistId ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-destructive/40 text-destructive hover:bg-destructive-soft"
                        disabled={deletingId !== null}
                        onClick={() => deleteExhibition(exhibition)}
                      >
                        <Trash2 className="size-3.5" /> {deletingId === exhibition.id ? "Deleting…" : "Delete"}
                      </Button>
                    ) : exhibition.type === "private" ? (
                      <Button size="sm" variant="outline" className="min-h-11" disabled={deletingId !== null} onClick={() => leaveGroup(exhibition)}>
                        {deletingId === exhibition.id ? "Leaving…" : "Leave group"}
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : listed.length ? (
          <p role="status" className="p-6 text-body-sm text-muted-foreground">No exhibition matches these filters.</p>
        ) : !error && !pending.length ? (
          <EmptyState
            title={isArtist && tab === "group" ? "No group exhibitions yet" : "No exhibitions yet"}
            description={isArtist && tab === "group" ? "Group exhibitions you host, join or are invited to appear here." : "Create one, add your artwork, and arrange it in the gallery."}
            action={<Button disabled={creating} onClick={() => setChoosingType(true)}><Plus className="size-4" /> {creating ? "Creating?" : "Create an exhibition"}</Button>}
          />
        ) : null}
      </AdminScroll>

      {paged.totalPages > 1 ? <div className="mt-4 shrink-0"><Pagination currentPage={paged.page} totalPages={paged.totalPages} onPageChange={setPage} label="Exhibition pages" /></div> : null}

      {createError ? <p role="alert" className="mt-4 text-body-sm text-destructive">{createError}</p> : null}
      {deleteError ? <p role="alert" className="mt-4 text-body-sm text-destructive">{deleteError}</p> : null}
      <Dialog.Root open={showInvitations} onOpenChange={setShowInvitations}>
        <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" /><Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[calc(100%_-_2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-surface p-6 shadow-xl">
          <Dialog.Title className="font-display text-h3">Exhibition invitations</Dialog.Title>
          <Dialog.Description className="mt-2 text-body-sm text-muted-foreground">Artists who invited you. Accepting lets you add your own artworks when the host opens the exhibition.</Dialog.Description>
          <div className="mt-5"><InvitationList onAnswered={() => { refreshInvitations(); refresh(); }} /></div>
          <Dialog.Close asChild><Button variant="outline" className="mt-6">Close</Button></Dialog.Close>
        </Dialog.Content></Dialog.Portal>
      </Dialog.Root>
      <Dialog.Root open={choosingType} onOpenChange={open => { setChoosingType(open); if (!open) setPendingType(null); }}>
        <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" /><Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%_-_2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-6 shadow-xl">
          <Dialog.Title className="font-display text-h3">Create an exhibition</Dialog.Title>
          <Dialog.Description className="mt-2 text-body-sm text-muted-foreground">{pendingType ? "Choose what the exhibition will show." : "Choose how the exhibition will be filled."}</Dialog.Description>
          <CreateExhibitionChoice
            role={currentUser?.role === "admin" ? "admin" : "artist"}
            pendingType={pendingType}
            creating={creating}
            onPickType={setPendingType}
            onCreate={(type, content) => void createDraft(type, content)}
          />
          {createError && <p role="alert" className="mt-4 text-destructive">{createError}</p>}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            {pendingType ? <Button type="button" variant="ghost" disabled={creating} onClick={() => setPendingType(null)}>Back</Button> : <span />}
            <Dialog.Close asChild><Button variant="outline" disabled={creating}>Cancel</Button></Dialog.Close>
          </div>
        </Dialog.Content></Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
