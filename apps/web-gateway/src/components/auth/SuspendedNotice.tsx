"use client";

import * as React from "react";
import { Lock } from "lucide-react";
import { useAuth } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import { Button } from "@/components/ui/button";

const MAX_MESSAGE = 1000;
const RECHECK_MS = 10_000;

export type ReportState = {
  open: boolean;
  message: string;
  busy: boolean;
  error: string | null;
  sent: boolean;
  /** ISO instant before which no new report can be filed; null when one can be filed now. */
  nextReportAt: string | null;
};

type Handlers = { onOpen: () => void; onCancel: () => void; onMessage: (value: string) => void; onSend: () => void; onSignOut: () => void; onRecheck: () => void };

const whenText = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** The lock screen itself, without hooks so its markup can be tested. Only an artist (`canReport`) gets the report button. */
export function SuspendedView({ reason, canReport, report, rechecking, onOpen, onCancel, onMessage, onSend, onSignOut, onRecheck }: { reason: string; canReport: boolean; report: ReportState; rechecking: boolean } & Handlers) {
  const waiting = report.nextReportAt !== null && new Date(report.nextReportAt).getTime() > Date.now();
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="suspended-title" className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-background p-6">
      <div className="w-full max-w-md text-center">
        <Lock className="mx-auto size-10 text-muted-foreground" aria-hidden />
        <h1 id="suspended-title" className="mt-5 font-display text-h2 text-foreground">Your account has been suspended</h1>
        {reason ? <p className="mt-3 text-body text-muted-foreground">Reason: {reason}</p> : null}
        <p className="mt-3 text-body-sm text-muted-foreground">
          You can&apos;t browse, buy or sell while the suspension lasts.{" "}
          {canReport ? "If you think this is a mistake, file a report and the ATELIER team will look at it." : "If you think this is a mistake, contact the ATELIER team."}
        </p>

        {report.open ? (
          <div className="mt-6 text-left">
            <label htmlFor="suspension-report" className="text-caption font-medium text-muted-foreground">
              What would you like the team to know?
            </label>
            <textarea
              id="suspension-report"
              value={report.message}
              onChange={(event) => onMessage(event.target.value)}
              maxLength={MAX_MESSAGE}
              rows={5}
              className="focus-ring mt-1.5 w-full rounded-md border border-border bg-surface px-4 py-2.5 text-body text-foreground"
            />
            <p className="mt-1 text-right text-caption text-muted-foreground">{report.message.length}/{MAX_MESSAGE}</p>
            {report.error ? <p role="alert" className="mt-2 text-body-sm text-destructive-foreground">{report.error}</p> : null}
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="ghost" onClick={onCancel}>Cancel</Button>
              <Button disabled={report.busy || !report.message.trim()} onClick={onSend}>Send report</Button>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {canReport ? (
                <Button variant="secondary" disabled={waiting} onClick={onOpen}>File a report</Button>
              ) : null}
              <Button variant="outline" onClick={onSignOut}>Sign out</Button>
            </div>
            <button type="button" disabled={rechecking} onClick={onRecheck} className="focus-ring mt-4 text-caption text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:no-underline">
              {rechecking ? "Checking…" : "Check again"}
            </button>
            {report.sent ? <p role="status" className="mt-4 text-body-sm text-foreground">Report sent. The ATELIER team will review it.</p> : null}
            {canReport && waiting ? <p className="mt-2 text-caption text-muted-foreground">You can file another report after {whenText(report.nextReportAt!)}.</p> : null}
          </>
        )}
      </div>
    </div>
  );
}

/** Covers the app for a suspended account: every API call already answers 401 for them, this says why. */
export function SuspendedNotice() {
  const { currentUser, logout, refreshUser } = useAuth();
  const [rechecking, setRechecking] = React.useState(false);
  const suspended = Boolean(currentUser?.suspension);
  const canReport = suspended && currentUser?.role === "artist";
  const [report, setReport] = React.useState<ReportState>({ open: false, message: "", busy: false, error: null, sent: false, nextReportAt: null });
  const patch = (next: Partial<ReportState>) => setReport((current) => ({ ...current, ...next }));

  const loadWait = React.useCallback(async () => {
    try {
      const status = await apiFetch<{ nextReportAt: string | null }>("/api/account/suspension-report");
      patch({ nextReportAt: status.nextReportAt });
    } catch {
      /* the button stays usable; the server still enforces the wait */
    }
  }, []);

  React.useEffect(() => {
    if (canReport) void loadWait();
  }, [canReport, loadWait]);

  // An admin can lift the suspension while this screen is up: look again every 10 s and when the tab regains focus,
  // so the user is let back in without a reload.
  // Only a lifted suspension refreshes the app state: a failed check (network hiccup) must not sign the user out.
  const look = React.useCallback(async () => {
    try {
      const me = await apiFetch<{ user: { suspension?: unknown } | null }>("/api/account/me");
      if (me.user && !me.user.suspension) await refreshUser();
    } catch {
      /* try again on the next tick */
    }
  }, [refreshUser]);
  const recheck = React.useCallback(async () => {
    setRechecking(true);
    try {
      await look();
    } finally {
      setRechecking(false);
    }
  }, [look]);

  React.useEffect(() => {
    if (!suspended) return;
    const timer = window.setInterval(() => void look(), RECHECK_MS);
    const onFocus = () => void look();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [suspended, look]);

  if (!currentUser?.suspension) return null;

  async function send() {
    patch({ busy: true, error: null });
    try {
      await apiFetch("/api/account/suspension-report", { method: "POST", body: JSON.stringify({ message: report.message }) });
      patch({ busy: false, open: false, message: "", sent: true });
    } catch (error) {
      patch({ busy: false, error: error instanceof Error ? error.message : "Couldn't send your report right now. Please try again." });
    }
    await loadWait();
  }

  return (
    <SuspendedView
      reason={currentUser.suspension.reason}
      canReport={canReport}
      report={report}
      rechecking={rechecking}
      onRecheck={() => void recheck()}
      onOpen={() => patch({ open: true, sent: false, error: null })}
      onCancel={() => patch({ open: false, error: null })}
      onMessage={(message) => patch({ message })}
      onSend={() => void send()}
      onSignOut={() => void logout()}
    />
  );
}
