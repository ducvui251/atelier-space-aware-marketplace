"use client";

import * as React from "react";
import { apiFetch, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const MAX = 140;

export function BannerConfigCard({ banner, suggestion, onSaved }: { banner: { text: string; enabled: boolean }; suggestion?: string; onSaved: () => void }) {
  const [text, setText] = React.useState(banner.text);
  const [enabled, setEnabled] = React.useState(banner.enabled);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const unchanged = text === banner.text && enabled === banner.enabled;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/config/banner", { method: "PUT", body: JSON.stringify({ text, enabled }) });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save the announcement. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rise-in rounded-lg border border-border bg-surface p-6" style={{ "--i": 1 } as React.CSSProperties}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-h3 text-foreground">Announcement bar</h2>
          <p className="mt-1 text-body-sm text-muted-foreground">One line shown above the storefront header. Visitors can dismiss it for their session.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Show announcement bar"
          onClick={() => { setEnabled((value) => !value); setSaved(false); }}
          className="focus-ring -m-2 flex h-11 w-16 shrink-0 items-center justify-center rounded-md"
        >
          <span className={cn("relative h-7 w-12 rounded-full transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]", enabled ? "bg-foreground" : "bg-muted")}>
            <span className={cn("absolute left-0.5 top-0.5 size-6 rounded-full transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]", enabled ? "translate-x-5 bg-background" : "bg-foreground")} />
          </span>
        </button>
      </div>

      <label className="mt-6 flex flex-col gap-2">
        <span className="flex justify-between text-label font-medium text-foreground">
          Text
          <span className={cn("tabular-nums font-normal", text.length > MAX ? "text-destructive" : "text-muted-foreground")}>{text.length}/{MAX}</span>
        </span>
        <Input value={text} onChange={(event) => { setText(event.target.value); setSaved(false); }} placeholder="Sale 10% on every artwork this week" />
      </label>

      {suggestion && text !== suggestion ? (
        <Button variant="ghost" size="sm" className="mt-2 -ml-3 h-auto min-h-11 whitespace-normal py-2 text-left" onClick={() => { setText(suggestion); setSaved(false); }}>
          Use sale details: {suggestion}
        </Button>
      ) : null}

      <p className="mt-5 text-caption text-muted-foreground">Preview</p>
      {/* the strip below is the storefront banner: it keeps the paper oxblood, not the lifted work-theme primary, so the preview shows what buyers see */}
      <div className={cn("mt-2 flex min-h-11 items-center justify-center rounded-md bg-[#7a3832] px-4 text-center text-body-sm text-primary-foreground transition-opacity duration-150", !enabled && "opacity-40")}>
        <p className="text-pretty">{text || "Your announcement appears here"}</p>
      </div>

      {error ? <p role="alert" className="mt-4 rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-body-sm text-destructive-foreground">{error}</p> : null}

      <div className="mt-5 flex items-center gap-3">
        <Button onClick={save} disabled={busy || unchanged || text.length > MAX}>{busy ? "Saving" : "Save announcement"}</Button>
        {saved && unchanged ? <span className="text-body-sm text-success-foreground" aria-live="polite">Saved</span> : null}
      </div>
    </section>
  );
}
