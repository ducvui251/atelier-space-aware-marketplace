"use client";

import * as React from "react";
import { CheckCircle2, CircleOff, Clock, type LucideIcon } from "lucide-react";
import type { PricingOverview, PricingStatus, SaleSettings } from "@atelier/contracts";
import { apiFetch, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { previewText, toLocalInput, toPayload, validateSaleForm, type SaleFormValues } from "./sale-form";

const STATUS: Record<PricingStatus, { label: string; icon: LucideIcon; className: string }> = {
  live: { label: "Live", icon: CheckCircle2, className: "bg-success-soft text-success-foreground" },
  scheduled: { label: "Scheduled", icon: Clock, className: "bg-warning-soft text-warning-foreground" },
  off: { label: "Off", icon: CircleOff, className: "bg-muted text-muted-foreground" },
};

const summary = (s: SaleSettings) => (s.enabled ? `${s.discountPercent}% on` : "off");

function initialValues(settings: SaleSettings): SaleFormValues {
  const now = new Date();
  const week = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  return {
    percent: String(settings.discountPercent),
    startsAt: toLocalInput(settings.startsAt) || toLocalInput(now.toISOString()),
    endsAt: toLocalInput(settings.endsAt) || toLocalInput(week.toISOString()),
  };
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-label font-medium text-foreground">{label}</span>
      {children}
      {error ? <span role="alert" className="text-caption text-destructive">{error}</span> : null}
    </label>
  );
}

export function SaleConfigCard({ overview, onSaved }: { overview: PricingOverview; onSaved: () => void }) {
  const { settings, status, history } = overview;
  const [values, setValues] = React.useState<SaleFormValues>(() => initialValues(settings));
  const [attempted, setAttempted] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState<"save" | "end" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const errors = validateSaleForm(values);
  const preview = previewText(values.percent);
  const StatusIcon = STATUS[status].icon;
  const set = (key: keyof SaleFormValues) => (event: React.ChangeEvent<HTMLInputElement>) => {
    setValues((current) => ({ ...current, [key]: event.target.value }));
    setConfirming(false);
  };

  async function put(body: unknown, which: "save" | "end") {
    setBusy(which);
    setError(null);
    try {
      await apiFetch("/api/admin/config/pricing", { method: "PUT", body: JSON.stringify(body) });
      setConfirming(false);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save the sale. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rise-in rounded-lg border border-border bg-surface p-6" style={{ "--i": 0 } as React.CSSProperties}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-h3 text-foreground">Storewide sale</h2>
          <p className="mt-1 text-body-sm text-muted-foreground">Lowers every artwork&apos;s price for buyers. Artists&apos; own prices and shipping stay as they are.</p>
        </div>
        <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-caption font-medium", STATUS[status].className)}>
          <StatusIcon className="size-3.5" aria-hidden />
          {STATUS[status].label}
        </span>
      </div>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-3">
        <Field label="Discount (%)" error={attempted ? errors.percent : undefined}>
          <Input inputMode="decimal" value={values.percent} onChange={set("percent")} aria-invalid={Boolean(attempted && errors.percent)} />
        </Field>
        <Field label="Starts" error={attempted ? errors.startsAt : undefined}>
          <Input type="datetime-local" value={values.startsAt} onChange={set("startsAt")} />
        </Field>
        <Field label="Ends" error={attempted ? errors.endsAt : undefined}>
          <Input type="datetime-local" value={values.endsAt} onChange={set("endsAt")} />
        </Field>
      </div>

      <p className="mt-4 min-h-6 text-body-sm text-muted-foreground" aria-live="polite">{preview}</p>

      {error ? <p role="alert" className="mt-2 rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-body-sm text-destructive-foreground">{error}</p> : null}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {confirming ? (
          <>
            <p className="text-body-sm text-foreground">Applies to every artwork in the store.</p>
            <Button onClick={() => put(toPayload(values, true), "save")} disabled={busy !== null}>{busy === "save" ? "Saving" : "Confirm"}</Button>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={busy !== null}>Cancel</Button>
          </>
        ) : (
          <>
            <Button
              onClick={() => {
                setAttempted(true);
                if (Object.keys(errors).length === 0) setConfirming(true);
              }}
            >
              {status === "live" ? "Update sale" : "Start sale"}
            </Button>
            {status !== "off" ? (
              <Button
                variant="outline"
                disabled={busy !== null}
                onClick={() => put({ enabled: false, discountPercent: settings.discountPercent, startsAt: settings.startsAt, endsAt: settings.endsAt }, "end")}
              >
                {busy === "end" ? "Ending" : "End sale now"}
              </Button>
            ) : null}
          </>
        )}
      </div>

      {history.length > 0 ? (
        <div className="mt-8 border-t border-border pt-5">
          <h3 className="text-label font-medium text-foreground">Recent changes</h3>
          <ul className="mt-3 flex flex-col gap-2">
            {history.map((row) => (
              <li key={row.at} className="flex flex-wrap justify-between gap-x-4 text-body-sm text-muted-foreground">
                <span className="min-w-0 truncate">{row.actor}: {row.before ? summary(row.before) : "new"} to {summary(row.after)}</span>
                <time dateTime={row.at} className="tabular-nums">{new Date(row.at).toLocaleString()}</time>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
