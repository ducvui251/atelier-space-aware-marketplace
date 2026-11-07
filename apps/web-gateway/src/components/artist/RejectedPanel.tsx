"use client";

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Artist } from "@/types";

const MAX_MESSAGE = 1000;

export type ResubmitForm = { bio: string; portfolioUrl: string; message: string };

const fieldLabel = "text-caption font-medium text-muted-foreground";

/** What a rejected artist sees: why, and a short form to fix the profile and send it back. Hook-free so its markup can be tested. */
export function RejectedView({ reason, form, busy, error, onChange, onSend }: {
  reason?: string;
  form: ResubmitForm;
  busy: boolean;
  error: string | null;
  onChange: (field: keyof ResubmitForm, value: string) => void;
  onSend: () => void;
}) {
  return (
    <section aria-labelledby="rejected-title" className="mt-6 rounded-lg border border-border bg-surface p-5">
      <h2 id="rejected-title" className="font-display text-h3 text-foreground">Your profile was not approved</h2>
      <p className="mt-2 text-body-sm text-muted-foreground">
        <span className="font-medium text-foreground">Reason from the admin:</span> {reason || "The admin did not leave a reason."}
      </p>
      <p className="mt-2 text-body-sm text-muted-foreground">
        Update your details below and send the profile back. Until it is approved, exhibitions, analytics, orders and new listings stay locked.
        Your name and photo are edited in <Link href="/artist/account" className="focus-ring font-medium text-foreground underline">your account</Link>.
      </p>

      <div className="mt-5 grid gap-4">
        <div>
          <label htmlFor="resubmit-bio" className={fieldLabel}>Bio</label>
          <textarea
            id="resubmit-bio"
            value={form.bio}
            onChange={(event) => onChange("bio", event.target.value)}
            rows={4}
            className="focus-ring mt-1.5 w-full rounded-md border border-border bg-surface px-4 py-2.5 text-body text-foreground"
          />
        </div>
        <div>
          <label htmlFor="resubmit-portfolio" className={fieldLabel}>Portfolio URL</label>
          <Input id="resubmit-portfolio" type="url" value={form.portfolioUrl} onChange={(event) => onChange("portfolioUrl", event.target.value)} placeholder="https://" className="mt-1.5" />
        </div>
        <div>
          <label htmlFor="resubmit-message" className={fieldLabel}>Message to the admin</label>
          <textarea
            id="resubmit-message"
            value={form.message}
            onChange={(event) => onChange("message", event.target.value)}
            maxLength={MAX_MESSAGE}
            rows={4}
            placeholder="What did you change?"
            className="focus-ring mt-1.5 w-full rounded-md border border-border bg-surface px-4 py-2.5 text-body text-foreground"
          />
          <p className="mt-1 text-right text-caption text-muted-foreground">{form.message.length}/{MAX_MESSAGE}</p>
        </div>
      </div>

      {error ? <p role="alert" className="mt-3 text-body-sm text-destructive-foreground">{error}</p> : null}
      <div className="mt-4 flex justify-end">
        <Button disabled={busy || !form.message.trim()} onClick={onSend}>{busy ? "Sending…" : "Resubmit for review"}</Button>
      </div>
    </section>
  );
}

/** Sends the profile back to the admin, then refreshes the signed-in artist so the page shows "Pending review" without a reload. */
export function RejectedPanel({ artist }: { artist: Artist }) {
  const { refreshUser } = useAuth();
  const [form, setForm] = React.useState<ResubmitForm>({ bio: artist.bio ?? "", portfolioUrl: artist.portfolioUrl ?? "", message: "" });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/artist/resubmit", { method: "POST", body: JSON.stringify(form) });
      await refreshUser();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't send your profile for review right now. Please try again.");
      setBusy(false);
    }
  }

  return <RejectedView reason={artist.verificationNote} form={form} busy={busy} error={error} onChange={(field, value) => setForm((current) => ({ ...current, [field]: value }))} onSend={() => void send()} />;
}
