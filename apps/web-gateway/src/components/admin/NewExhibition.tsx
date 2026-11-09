"use client";

import { usePortalContainer } from "@/components/ui/portal-container";
import * as React from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/client/api";
import { createExhibitionDraft, type AiExhibitionOptions, type ExhibitionKind } from "@/lib/create-exhibition";

interface Option { type: ExhibitionKind; title: string; description: string; ai?: AiExhibitionOptions }

const OPTIONS: Option[] = [
  { type: "individual", title: "Curated Exhibition", description: "Choose your images and arrange the gallery yourself." },
  { type: "public", title: "Group Exhibition", description: "Design a themed gallery where verified artists contribute their artworks." },
];

/** AI exhibitions hang only AI-generated works, which are for viewing and never sold. The system also opens and fills its own "AI Gallery" rooms. */
const AI_OPTIONS: Option[] = [
  { type: "individual", title: "AI Curated Exhibition", description: "Choose AI-generated images and arrange the gallery yourself.", ai: { contentKind: "ai", fillMode: "manual" } },
  { type: "public", title: "AI Group Exhibition", description: "Design a gallery where verified artists contribute their AI-generated artworks.", ai: { contentKind: "ai", fillMode: "open_call" } },
];

function OptionButton({ option, creating, onChoose }: { option: Option; creating: boolean; onChoose: (type: ExhibitionKind, ai?: AiExhibitionOptions) => void }) {
  return (
    <button
      type="button"
      disabled={creating}
      onClick={() => (option.ai ? onChoose(option.type, option.ai) : onChoose(option.type))}
      className="focus-ring rounded-lg border border-border p-5 text-left transition hover:border-primary hover:bg-muted disabled:opacity-50"
    >
      <span className="block font-medium text-foreground">{option.title}</span>
      <span className="mt-2 block text-body-sm text-muted-foreground">{option.description}</span>
    </button>
  );
}

/** The kinds of exhibition an admin can start; `includeAi` adds the AI ones. Hook-free for tests. */
export function ExhibitionKindChoice({ creating, error, onChoose, includeAi = false }: { creating: boolean; error: string | null; onChoose: (type: ExhibitionKind, ai?: AiExhibitionOptions) => void; includeAi?: boolean }) {
  return (
    <>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {OPTIONS.map((option) => <OptionButton key={option.title} option={option} creating={creating} onChoose={onChoose} />)}
      </div>
      {includeAi ? (
        <>
          <p className="eyebrow mt-6">AI exhibitions</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {AI_OPTIONS.map((option) => <OptionButton key={option.title} option={option} creating={creating} onChoose={onChoose} />)}
          </div>
        </>
      ) : null}
      {error ? <p role="alert" className="mt-4 text-body-sm text-destructive-foreground">{error}</p> : null}
    </>
  );
}

/** "New exhibition" for the admin dashboard: pick the kind, an empty draft is made and its editor opens. */
export function NewExhibitionButton() {
  const portalContainer = usePortalContainer(); // dialogs open inside the themed workspace
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const creatingRef = React.useRef(false);
  const [error, setError] = React.useState<string | null>(null);

  async function create(type: ExhibitionKind, ai?: AiExhibitionOptions) {
    if (creatingRef.current) return; // two quick clicks make one exhibition
    creatingRef.current = true;
    setCreating(true);
    setError(null);
    try {
      const { editorPath } = await createExhibitionDraft(type, (url, body) => apiFetch<{ id: string }>(url, { method: "POST", body }), ai);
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
      <Dialog.Root open={open} onOpenChange={(next) => { if (!creating) setOpen(next); }}>
        <Dialog.Portal container={portalContainer}>
          <Dialog.Overlay className="modal-overlay fixed inset-0 z-50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[min(94vw,640px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-surface p-6 shadow-lg">
            <Dialog.Title className="font-display text-h3 text-foreground">New exhibition</Dialog.Title>
            <Dialog.Description className="mt-2 text-body-sm text-muted-foreground">Choose how the exhibition will be filled. You can name and publish it in the editor.</Dialog.Description>
            <ExhibitionKindChoice includeAi creating={creating} error={error} onChoose={(type, ai) => void create(type, ai)} />
            <Dialog.Close asChild>
              <Button variant="outline" disabled={creating} className="mt-6">Cancel</Button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
