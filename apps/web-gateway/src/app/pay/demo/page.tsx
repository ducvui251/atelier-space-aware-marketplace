"use client";

import * as React from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/client/api";
import { formatVnd } from "@/lib/client/bank-transfer";

interface DemoPayment { code: string; amountVnd: number; status: "open" | "completed" | "expired" }

/** DEMO ONLY: the "bank app" a phone lands on after scanning the transfer QR. No money moves. */
function DemoPay() {
  const code = useSearchParams().get("code") ?? "";
  const [payment, setPayment] = React.useState<DemoPayment | null>(null);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(
    () => apiFetch<DemoPayment>(`/api/pay/demo?code=${encodeURIComponent(code)}`).then(setPayment),
    [code],
  );
  React.useEffect(() => {
    load().catch(() => setError("This demo payment was not found."));
  }, [load]);

  const settle = async (action: "confirm" | "cancel") => {
    setBusy(true);
    setError("");
    try {
      await apiFetch("/api/pay/demo", { method: "POST", body: JSON.stringify({ code, action }) });
      await load();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-5 rounded-xl border border-border bg-surface p-8 text-center backdrop-blur-xl">
      <p className="text-label uppercase tracking-widest text-muted-foreground">Demo bank · no real money</p>
      {payment ? (
        <>
          <p className="text-3xl font-semibold text-foreground">{formatVnd(payment.amountVnd)}</p>
          <p className="text-body text-muted-foreground">To ATELIER · content {payment.code}</p>
          {payment.status === "open" ? (
            <div className="flex w-full flex-col gap-2">
              <Button className="w-full" size="lg" disabled={busy} onClick={() => settle("confirm")}>{busy ? "Please wait…" : "Confirm transfer"}</Button>
              <Button className="w-full" size="lg" variant="outline" disabled={busy} onClick={() => settle("cancel")}>Cancel transaction</Button>
            </div>
          ) : (
            <p role="status" className="text-body font-medium text-foreground">
              {payment.status === "completed" ? "✓ Transfer successful. You can go back to your computer." : "This payment was cancelled or has expired."}
            </p>
          )}
        </>
      ) : error ? null : <p className="text-body text-muted-foreground">Loading…</p>}
      {error ? <p role="alert" className="text-body-sm text-destructive">{error}</p> : null}
    </div>
  );
}

export default function DemoPayPage() {
  return (
    <PageContainer className="py-10">
      <Suspense fallback={null}>
        <DemoPay />
      </Suspense>
    </PageContainer>
  );
}
