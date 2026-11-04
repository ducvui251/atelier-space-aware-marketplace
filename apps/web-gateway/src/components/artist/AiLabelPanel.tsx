"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";
import { isAiLabelled } from "@atelier/contracts";
import { apiFetch } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Artwork } from "@/types";

const MIN_REASON = 10;
const MAX_REASON = 1000;
const fieldLabel = "text-caption font-medium text-muted-foreground";

/** What the artist is told about the AI label on one of their works, or null when it carries none. */
export function aiLabelNotice(artwork: Pick<Artwork, "creationMethod" | "aiMetadataHit" | "aiDetectionStatus">): { title: string; body: string } | null {
  const status = artwork.aiDetectionStatus ?? "none";
  if (status === "prompt_mismatch") return { title: "Waiting for review", body: "The prompt you gave does not seem to describe this image, so an admin will look at it before it is shown." };
  if (!isAiLabelled(artwork)) return null;
  if (status === "disputed") return { title: "AI label under review", body: "You disputed the AI label. An admin will decide. Until then the work stays in the AI gallery." };
  if (status === "confirmed_ai") return { title: "Confirmed as AI-generated", body: "An admin reviewed your dispute and kept the AI label. The work hangs in AI exhibitions and is not for sale." };
  if (status === "detected") return { title: "Detected as AI-generated", body: "Our check thinks this image was made with AI, so it hangs in AI exhibitions and is not for sale. If you made it yourself, you can dispute this." };
  return { title: "AI-generated", body: "AI-generated works hang in AI exhibitions and are not for sale." };
}

export type DisputeForm = { reason: string; evidenceUrl: string };

/** The AI label on one work, and for a detected one the short form to dispute it. Hook-free so its markup can be tested. */
export function AiLabelView({ artwork, open, form, busy, error, onOpen, onChange, onSend }: {
  artwork: Pick<Artwork, "id" | "creationMethod" | "aiMetadataHit" | "aiDetectionStatus" | "aiScore">;
  open: boolean;
  form: DisputeForm;
  busy: boolean;
  error: string | null;
  onOpen: () => void;
  onChange: (field: keyof DisputeForm, value: string) => void;
  onSend: () => void;
}) {
  const notice = aiLabelNotice(artwork);
  if (!notice) return null;
  const canDispute = artwork.aiDetectionStatus === "detected";
  const id = `dispute-${artwork.id}`;
  return (
    <div className="mt-1 rounded-md border border-border bg-muted px-3 py-2 text-caption text-foreground">
      <p className="flex items-center gap-1.5 font-medium"><Sparkles className="size-3.5 shrink-0" />{notice.title}</p>
      <p className="mt-1 text-muted-foreground">{notice.body}</p>
      {canDispute && !open ? <Button size="sm" variant="outline" className="mt-2" onClick={onOpen}>Dispute this label</Button> : null}
      {canDispute && open ? (
        <div className="mt-3 grid gap-3">
          <div>
            <label htmlFor={`${id}-reason`} className={fieldLabel}>How did you make this work?</label>
            <textarea
              id={`${id}-reason`}
              value={form.reason}
              onChange={(event) => onChange("reason", event.target.value)}
              maxLength={MAX_REASON}
              rows={3}
              placeholder="Materials, tools, how long it took…"
              className="focus-ring mt-1.5 w-full rounded-md border border-border bg-surface px-3 py-2 text-body-sm text-foreground"
            />
          </div>
          <div>
            <label htmlFor={`${id}-evidence`} className={fieldLabel}>Link to proof <span className="font-normal">(optional: work in progress, sketches)</span></label>
            <Input id={`${id}-evidence`} type="url" value={form.evidenceUrl} onChange={(event) => onChange("evidenceUrl", event.target.value)} placeholder="https://" className="mt-1.5" />
          </div>
          {error ? <p role="alert" className="text-body-sm text-destructive-foreground">{error}</p> : null}
          <div className="flex justify-end">
            <Button size="sm" disabled={busy || form.reason.trim().length < MIN_REASON} onClick={onSend}>{busy ? "Sending…" : "Send dispute"}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The AI label on one of the artist's works; sends a dispute and asks the list to refresh so the status updates without a reload. */
export function AiLabelPanel({ artwork, onChanged }: { artwork: Artwork; onChanged: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState<DisputeForm>({ reason: "", evidenceUrl: "" });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/artist/artworks/${encodeURIComponent(artwork.id)}/ai-dispute`, {
        method: "POST",
        body: JSON.stringify({ reason: form.reason, ...(form.evidenceUrl.trim() ? { evidenceUrl: form.evidenceUrl.trim() } : {}) }),
      });
      setOpen(false);
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't send your dispute right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <AiLabelView artwork={artwork} open={open} form={form} busy={busy} error={error} onOpen={() => setOpen(true)} onChange={(field, value) => setForm((current) => ({ ...current, [field]: value }))} onSend={() => void send()} />;
}
