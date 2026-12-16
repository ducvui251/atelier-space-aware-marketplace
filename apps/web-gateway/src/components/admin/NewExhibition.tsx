"use client";

import { usePortalContainer } from "@/components/ui/portal-container";
import * as React from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/client/api";
import { createExhibitionDraft, type NewExhibitionContent, type NewExhibitionType } from "@/lib/create-exhibition";
import { CreateExhibitionChoice } from "@/components/exhibitions/CreateExhibitionChoice";

export function NewExhibitionButton() {
  const portalContainer = usePortalContainer(); // dialogs open inside the themed workspace
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pendingType, setPendingType] = React.useState<NewExhibitionType | null>(null);
  const [creating, setCreating] = React.useState(false);
  const creatingRef = React.useRef(false);
  const [error, setError] = React.useState<string | null>(null);

  async function create(type: NewExhibitionType, content: NewExhibitionContent) {
    if (creatingRef.current) return; // two quick clicks make one exhibition
    creatingRef.current = true;
    setCreating(true);
    setError(null);
    try {
      const { editorPath } = await createExhibitionDraft(type, (url, body) => apiFetch<{ id: string }>(url, { method: "POST", body }), content);
      router.push(editorPath);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not create exhibition. Please try again.");
      creatingRef.current = false;
      setCreating(false);
    }
  }

  return (
    <>
      <Button onClick={() => { setError(null); setOpen(true); }}>
        <Plus className="size-4" /> New exhibition
      </Button>
      <Dialog.Root open={open} onOpenChange={(next) => { if (creatingRef.current) return; setOpen(next); if (!next) setPendingType(null); }}>
        <Dialog.Portal container={portalContainer}>
          <Dialog.Overlay className="modal-overlay fixed inset-0 z-50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[min(94vw,640px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-surface p-6 shadow-lg">
            <Dialog.Title className="font-display text-h3 text-foreground">Create an exhibition</Dialog.Title>
            <Dialog.Description className="mt-2 text-body-sm text-muted-foreground">{pendingType ? "Choose what the exhibition will show." : "Choose how the exhibition will be filled."}</Dialog.Description>
            <CreateExhibitionChoice pendingType={pendingType} creating={creating} onPickType={setPendingType} onCreate={(type, content) => void create(type, content)} />
            {error ? <p role="alert" className="mt-4 text-body-sm text-destructive-foreground">{error}</p> : null}
            <div className="mt-6 flex items-center justify-between gap-3">
              {pendingType ? <Button type="button" variant="ghost" disabled={creating} onClick={() => { setPendingType(null); setError(null); }}>Back</Button> : <span />}
              <Dialog.Close asChild><Button variant="outline" disabled={creating}>Cancel</Button></Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
