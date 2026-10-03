"use client";

import { ExhibitionEditor } from "@/components/exhibition-editor/ExhibitionEditor";

export function ExhibitionWorkspace({ id }: { id: string }) {
  return (
    <div className="grid gap-4">
      <div className="rounded-lg border border-border bg-surface p-4 sm:p-5">
        <h1 className="font-display text-h3 text-foreground">Define your exhibition space</h1>
        <p className="mt-1 max-w-2xl text-body-sm text-muted-foreground">
          Edit the exhibition space with the unified Define Space editor.
        </p>
      </div>
      <ExhibitionEditor id={id} />
    </div>
  );
}
