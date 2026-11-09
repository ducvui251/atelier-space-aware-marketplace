"use client";

import * as React from "react";
import { apiFetch, ApiError } from "@/lib/client/api";
import { useApiResource } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type Config = { autoCreate: boolean; templateId: string | null; defaultTemplateId: string; templateIds: string[] };
type SyncResult = { removed: number; placed: number; created: number; leftover: number };

/** Plain-words result of a sync, for the line shown under the buttons. */
export function describeSync(result: SyncResult): string {
  const parts = [
    result.placed ? `hung ${result.placed} artwork${result.placed === 1 ? "" : "s"}` : null,
    result.created ? `opened ${result.created} new AI ${result.created === 1 ? "gallery" : "galleries"}` : null,
    result.removed ? `took down ${result.removed}` : null,
  ].filter(Boolean);
  const waiting = result.leftover ? ` ${result.leftover} still waiting for a free frame.` : "";
  return parts.length ? `Done: ${parts.join(", ")}.${waiting}` : `Nothing to change.${waiting}`;
}

/** Hook-free body so it can be rendered in tests. */
export function AiGalleryConfigForm({ config, busy, error, message, onToggle, onTemplate, onSync }: {
  config: Config; busy: boolean; error: string | null; message: string | null;
  onToggle: () => void; onTemplate: (templateId: string | null) => void; onSync: (createNow: boolean) => void;
}) {
  return (
    <section className="rise-in rounded-lg border border-border bg-surface p-6" style={{ "--i": 3 } as React.CSSProperties}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-h3 text-foreground">AI galleries</h2>
          <p className="mt-1 text-body-sm text-muted-foreground">AI-generated artworks hang only in AI exhibitions and are never sold. The system hangs them automatically and opens a new AI Gallery when the current one is full.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={config.autoCreate}
          aria-label="Open new AI galleries automatically"
          disabled={busy}
          onClick={onToggle}
          className="focus-ring -m-2 flex h-11 w-16 shrink-0 items-center justify-center rounded-md"
        >
          <span className={cn("relative h-7 w-12 rounded-full transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]", config.autoCreate ? "bg-foreground" : "bg-muted")}>
            <span className={cn("absolute left-0.5 top-0.5 size-6 rounded-full transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]", config.autoCreate ? "translate-x-5 bg-background" : "bg-foreground")} />
          </span>
        </button>
      </div>

      <label className="mt-6 flex flex-col gap-2">
        <span className="text-label font-medium text-foreground">Room for new AI galleries</span>
        <select
          className="focus-ring h-11 w-full rounded-md border border-border bg-surface px-4 text-body text-foreground"
          value={config.templateId ?? ""}
          disabled={busy}
          onChange={(event) => onTemplate(event.target.value || null)}
        >
          <option value="">Largest room ({config.defaultTemplateId})</option>
          {config.templateIds.map((id) => <option key={id} value={id}>{id}</option>)}
        </select>
      </label>

      {error ? <p role="alert" className="mt-4 rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-body-sm text-destructive-foreground">{error}</p> : null}
      {message ? <p className="mt-4 text-body-sm text-success-foreground" aria-live="polite">{message}</p> : null}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => onSync(false)} disabled={busy}>{busy ? "Working" : "Hang AI works now"}</Button>
        <Button onClick={() => onSync(true)} disabled={busy || !config.autoCreate}>Create AI exhibition now</Button>
      </div>
      <p className="mt-3 text-caption text-muted-foreground">&ldquo;Create AI exhibition now&rdquo; also opens a room for a partial batch instead of waiting for a full one.</p>
    </section>
  );
}

/** Self-loading card for the admin Config page (the other cards are fed by /api/admin/config; this one has its own endpoint). */
export function AiGalleryConfigCard() {
  const { data, loading, error: loadError, refresh } = useApiResource<Config>("/api/admin/ai-gallery");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  async function run(work: () => Promise<void>, failure: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try { await work(); } catch (err) { setError(err instanceof ApiError ? err.message : failure); } finally { setBusy(false); }
  }

  if (loading && !data) return <Skeleton className="h-[300px] w-full rounded-lg" />;
  if (!data) return <p role="alert" className="rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">Couldn&apos;t load the AI gallery settings{loadError ? `: ${loadError}` : ""}.</p>;
  return (
    <AiGalleryConfigForm
      config={data}
      busy={busy}
      error={error}
      message={message}
      onToggle={() => void run(async () => { await apiFetch("/api/admin/ai-gallery", { method: "PATCH", body: JSON.stringify({ autoCreate: !data.autoCreate }) }); refresh(); }, "Couldn't save the setting. Try again.")}
      onTemplate={(templateId) => void run(async () => { await apiFetch("/api/admin/ai-gallery", { method: "PATCH", body: JSON.stringify({ templateId }) }); refresh(); }, "Couldn't save the room. Try again.")}
      onSync={(createNow) => void run(async () => { setMessage(describeSync(await apiFetch<SyncResult>("/api/admin/ai-gallery/sync", { method: "POST", body: JSON.stringify({ createNow }) }))); }, "Couldn't update the AI galleries. Try again.")}
    />
  );
}
