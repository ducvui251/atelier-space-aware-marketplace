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

  async function createDraft(type: "individual" | "public" = "individual") {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    setCreateError(null);
    try {
      const exhibition = await apiFetch<Exhibition>("/api/exhibitions", {
        method: "POST",
        body: JSON.stringify({ type, title: type === "public" ? "Untitled group exhibition" : "Untitled exhibition", slug: `draft-${crypto.randomUUID()}`, roomTemplateId: EXHIBITION_BUILDER_ROOM_TEMPLATE_ID, scene: createDefaultScene() }),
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

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-h2 text-foreground">Your exhibitions</h1>
        </div>
        <Button disabled={creating} onClick={() => currentUser?.role === "admin" ? setChoosingType(true) : void createDraft()}><Plus className="size-4" /> {creating ? "Creating?" : "New exhibition"}</Button>
      </div>

      {error ? (
        <div className="mt-6 flex flex-col gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>Couldn&apos;t load exhibitions: {error}</span>
          <Button size="sm" variant="outline" onClick={refresh}><RefreshCw className="size-3.5" /> Retry</Button>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {[0, 1].map((key) => <Skeleton key={key} className="h-36 rounded-lg" />)}
        </div>
      ) : exhibitions.length ? (
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {exhibitions.map((exhibition) => (
            <article key={exhibition.id} className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate font-display text-h3 text-foreground">{exhibition.title}</h2>
                  <p className="mt-1 truncate text-caption text-muted-foreground">/exhibitions/{exhibition.slug}</p>
                </div>
                <span className={`shrink-0 rounded-full border px-2.5 py-1 text-caption capitalize ${statusClass(exhibition.status)}`}>
                  {exhibition.status === "artists" ? "Open for Artists" : exhibition.status}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                <p className="text-caption text-muted-foreground">{exhibition.type === "public" ? "Group Exhibition" : "Curated Exhibition"} · {exhibition.artworkCount} {exhibition.artworkCount === 1 ? "artwork" : "artworks"}</p>
                <div className="flex gap-2">
                  {["artists", "published"].includes(exhibition.status) ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/exhibitions/${exhibition.slug}`} target="_blank"><ArrowUpRight className="size-3.5" /> View</Link>
                    </Button>
                  ) : null}
                  <Button asChild size="sm" variant="outline"><Link href={currentUser?.role === "artist" && exhibition.type === "public" ? `/exhibitions/contribute/${exhibition.id}` : `/exhibitions/manage/${exhibition.id}`}>Edit</Link></Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-destructive/40 text-destructive hover:bg-destructive-soft"
                    disabled={deletingId !== null}
                    onClick={() => deleteExhibition(exhibition)}
                  >
                    <Trash2 className="size-3.5" /> {deletingId === exhibition.id ? "Deleting…" : "Delete"}
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : !error ? (
        <div className="mt-10">
          <EmptyState
            title="No exhibitions yet"
            description="Create one, add your artwork, and arrange it in the gallery."
            action={<Button disabled={creating} onClick={() => currentUser?.role === "admin" ? setChoosingType(true) : void createDraft()}><Plus className="size-4" /> {creating ? "Creating?" : "Create an exhibition"}</Button>}
          />
        </div>
      ) : null}

      {createError ? <p role="alert" className="mt-4 text-body-sm text-destructive">{createError}</p> : null}
      {deleteError ? <p role="alert" className="mt-4 text-body-sm text-destructive">{deleteError}</p> : null}
      <Dialog.Root open={choosingType} onOpenChange={setChoosingType}>
        <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" /><Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%_-_2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-6 shadow-xl">
          <Dialog.Title className="font-display text-h3">Create an exhibition</Dialog.Title>
          <Dialog.Description className="mt-2 text-body-sm text-muted-foreground">Choose how the exhibition will be filled.</Dialog.Description>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {([{ type: "individual", title: "Curated Exhibition", description: "Choose your images and arrange the gallery yourself." }, { type: "public", title: "Group Exhibition", description: "Design a themed gallery where verified artists contribute their artworks." }] as const).map(option => <button key={option.type} disabled={creating} onClick={() => void createDraft(option.type)} className="rounded-lg border border-border p-5 text-left transition hover:border-primary hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"><span className="block font-medium">{option.title}</span><span className="mt-2 block text-body-sm text-muted-foreground">{option.description}</span></button>)}
          </div>
          {createError && <p role="alert" className="mt-4 text-destructive">{createError}</p>}
          <Dialog.Close asChild><Button variant="outline" disabled={creating} className="mt-6">Cancel</Button></Dialog.Close>
        </Dialog.Content></Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
