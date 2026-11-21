"use client";
import * as Dialog from "@radix-ui/react-dialog";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Plus, RefreshCw, Trash2 } from "lucide-react";
import { EXHIBITION_BUILDER_ROOM_TEMPLATE_ID, type Exhibition } from "@atelier/contracts";
import { ApiError, apiFetch } from "@/lib/client/api";
import { useAuth, useApiResource } from "@/lib/client/hooks";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useRef, useState } from "react";
import { createDefaultScene } from "../exhibition-editor/editor-state";
import { ExhibitionMusicButton } from "@/components/admin/ExhibitionMusicButton";
import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import { AdminListHeader, AdminScroll, LIST_PANEL } from "@/components/admin/AdminFit";
import { ExhibitionThumb } from "@/components/exhibitions/ExhibitionThumb";
import { canSetMusic, exhibitionEditHref, exhibitionStatusLabel, exhibitionTypeLabel, exhibitionTypeOptions } from "@/lib/private-group-ui";

/** One column template for the header and every row, so the columns line up. */
const COLS = "lg:grid-cols-[56px_minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,.7fr)_120px_390px]";

function statusClass(status: Exhibition["status"]) {
  if (status === "published") return "border-success/30 bg-success-soft text-success-foreground";
  if (status === "archived") return "border-border bg-muted text-muted-foreground";
  return "border-warning/30 bg-warning-soft text-warning-foreground";
}

export function ExhibitionManager() {
  const router = useRouter();
  const { currentUser } = useAuth();
  const [choosingType, setChoosingType] = useState(false);
  const creatingRef = useRef(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  async function createDraft(type: "individual" | "public" | "private" = "individual") {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    setCreateError(null);
    try {
      const exhibition = await apiFetch<Exhibition>("/api/exhibitions", {
        method: "POST",
        body: JSON.stringify({ type, title: type === "public" ? "Untitled group exhibition" : type === "private" ? "Untitled private group" : "Untitled exhibition", slug: `draft-${crypto.randomUUID()}`, roomTemplateId: EXHIBITION_BUILDER_ROOM_TEMPLATE_ID, scene: createDefaultScene() }),
      });
      router.push(`/exhibitions/manage/${encodeURIComponent(exhibition.id)}`);
    } catch (error) {
      setCreateError(error instanceof ApiError ? error.message : "Could not create exhibition. Please try again.");
      creatingRef.current = false;
      setCreating(false);
    }
  }

  const { data, loading, error, refresh } = useApiResource<{ items: Exhibition[]; total: number }>("/api/exhibitions");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const exhibitions = data?.items ?? [];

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
        <p className="text-body-sm text-muted-foreground">{exhibitions.length} exhibition{exhibitions.length === 1 ? "" : "s"} · open one to edit it</p>
        <div className="flex flex-wrap gap-2">
          {currentUser?.role === "artist" ? <Button asChild variant="outline" className="min-h-11"><Link href="/exhibitions/invitations">Invitations</Link></Button> : null}
          <Button disabled={creating} onClick={() => setChoosingType(true)}><Plus className="size-4" /> {creating ? "Creating?" : "New exhibition"}</Button>
        </div>
      </div>

      {error ? (
        <div className="mt-4 flex shrink-0 flex-col gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>Couldn&apos;t load exhibitions: {error}</span>
          <Button size="sm" variant="outline" onClick={refresh}><RefreshCw className="size-3.5" /> Retry</Button>
        </div>
      ) : null}

      <AdminScroll className={`mt-4 ${LIST_PANEL}`}>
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
                    <p className="truncate text-body-sm font-medium text-foreground">{exhibition.title}</p>
                    <p className="truncate text-caption text-muted-foreground">/exhibitions/{exhibition.slug}<span className="lg:hidden"> · {exhibitionTypeLabel(exhibition.type)} · {exhibition.artworkCount} {exhibition.artworkCount === 1 ? "artwork" : "artworks"}</span></p>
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
        ) : !error ? (
          <EmptyState
            title="No exhibitions yet"
            description="Create one, add your artwork, and arrange it in the gallery."
            action={<Button disabled={creating} onClick={() => setChoosingType(true)}><Plus className="size-4" /> {creating ? "Creating?" : "Create an exhibition"}</Button>}
          />
        ) : null}
      </AdminScroll>

      {createError ? <p role="alert" className="mt-4 text-body-sm text-destructive">{createError}</p> : null}
      {deleteError ? <p role="alert" className="mt-4 text-body-sm text-destructive">{deleteError}</p> : null}
      <Dialog.Root open={choosingType} onOpenChange={setChoosingType}>
        <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" /><Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%_-_2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-6 shadow-xl">
          <Dialog.Title className="font-display text-h3">Create an exhibition</Dialog.Title>
          <Dialog.Description className="mt-2 text-body-sm text-muted-foreground">Choose how the exhibition will be filled.</Dialog.Description>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {exhibitionTypeOptions(currentUser?.role === "admin" ? "admin" : "artist").map(option => <button key={option.type} disabled={creating} onClick={() => void createDraft(option.type)} className="rounded-lg border border-border p-5 text-left transition hover:border-primary hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"><span className="block font-medium">{option.title}</span><span className="mt-2 block text-body-sm text-muted-foreground">{option.description}</span></button>)}
          </div>
          {createError && <p role="alert" className="mt-4 text-destructive">{createError}</p>}
          <Dialog.Close asChild><Button variant="outline" disabled={creating} className="mt-6">Cancel</Button></Dialog.Close>
        </Dialog.Content></Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
