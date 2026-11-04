"use client";

import * as React from "react";
import Link from "next/link";
import { isAiLabelled } from "@atelier/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/admin/ArtworkReviewFields";
import { apiFetch } from "@/lib/client/api";
import type { Artwork } from "@/types";

export type AiDecision = "confirmed_ai" | "cleared" | "clean";

const percent = (value: number) => `${Math.round(value * 100)}%`;
const words = (value: string) => value.replace("_", " ");

/** Whether the admin has anything to see or decide about this work's AI label. */
export function hasAiReview(artwork: Pick<Artwork, "creationMethod" | "aiMetadataHit" | "aiDetectionStatus">): boolean {
  return isAiLabelled(artwork) || artwork.aiDetectionStatus === "prompt_mismatch";
}

/** What the system found, and the decisions an admin may make from here. Hook-free so its markup can be tested. */
export function AiReviewView({ artwork, busy, error, onDecide }: {
  artwork: Pick<Artwork, "id" | "creationMethod" | "aiTool" | "aiPrompt" | "aiMetadataHit" | "aiScore" | "aiModel" | "aiPromptScore" | "aiDetectionStatus">;
  busy: boolean;
  error: string | null;
  onDecide: (decision: AiDecision) => void;
}) {
  const status = artwork.aiDetectionStatus ?? "none";
  return (
    <section aria-label="AI check" className="mt-5 rounded-lg border border-border bg-muted/30 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="eyebrow">AI check</p>
        <Badge variant={status === "prompt_mismatch" || status === "detected" || status === "disputed" ? "warning" : "neutral"} className="capitalize">{words(status)}</Badge>
      </div>
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <Field label="Declared by the artist"><span className="capitalize">{words(artwork.creationMethod ?? "human")}</span></Field>
        <Field label="Detector score">{artwork.aiScore !== undefined ? `${percent(artwork.aiScore)} likely AI-generated${artwork.aiModel ? ` (${artwork.aiModel})` : ""}` : "Not scanned"}</Field>
        <Field label="Marker in the file">{artwork.aiMetadataHit ? "Yes, the file says it was made by an AI tool" : "None found"}</Field>
        {artwork.aiTool ? <Field label="Tool">{artwork.aiTool}</Field> : null}
        {artwork.aiPromptScore !== undefined ? <Field label="Prompt matches the image">{percent(artwork.aiPromptScore)}</Field> : null}
      </div>
      {artwork.aiPrompt ? <div className="mt-3"><Field label="Prompt"><span className="whitespace-pre-wrap break-words">{artwork.aiPrompt}</span></Field></div> : null}

      {status === "prompt_mismatch" ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <p className="w-full text-caption text-muted-foreground">The prompt does not seem to describe this image. Nothing hangs until you decide.</p>
          <Button size="sm" disabled={busy} onClick={() => onDecide("clean")}>Prompt is fine</Button>
        </div>
      ) : null}
      {status === "detected" ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <p className="w-full text-caption text-muted-foreground">Detectors are unreliable on paintings and screenshots. Decide only on clear evidence.</p>
          <Button size="sm" disabled={busy} onClick={() => onDecide("confirmed_ai")}>Confirm AI</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onDecide("cleared")}>Clear: made by hand</Button>
        </div>
      ) : null}
      {status === "disputed" ? (
        <p className="mt-4 text-caption text-muted-foreground">
          The artist disputed this label. Decide it in <Link href="/admin/complaints?status=open" className="underline underline-offset-2 hover:text-primary">Complaints</Link>.
        </p>
      ) : null}
      {error ? <p role="alert" className="mt-3 text-caption text-destructive-foreground">{error}</p> : null}
    </section>
  );
}

/** The AI check for one artwork in the admin popup; a decision reloads the list so the new label shows. */
export function AiReviewSection({ artwork, onChanged }: { artwork: Artwork; onChanged: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function decide(decision: AiDecision) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/artworks/${encodeURIComponent(artwork.id)}/ai-status`, { method: "POST", body: JSON.stringify({ status: decision }) });
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save the decision. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!hasAiReview(artwork)) return null;
  return <AiReviewView artwork={artwork} busy={busy} error={error} onDecide={(decision) => void decide(decision)} />;
}
