"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/client/api";
import { toDataURL } from "qrcode";
import { formatVnd, pollUntil, safeQrUrl, type BankSession } from "@/lib/client/bank-transfer";

const POLL_MS = 3000;

/** The QR, amount and deadline come from the server's stored session; the deadline is the checkout window from when the order was made. */
export function BankTransferView({ sessionId, session }: { sessionId: string; session: BankSession }) {
  const router = useRouter();
  const [expired, setExpired] = React.useState(session.status !== "open");
  const [cancelling, setCancelling] = React.useState(false);
  const [cancelError, setCancelError] = React.useState<string | null>(null);
  // Demo mode: the QR opens our own confirm page on a phone instead of a banking app.
  const [demoQr, setDemoQr] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (session.demoPayUrl) toDataURL(session.demoPayUrl, { width: 512, margin: 1 }).then(setDemoQr, () => setDemoQr(null));
  }, [session.demoPayUrl]);
  const qrUrl = session.demoPayUrl ? demoQr : safeQrUrl(session.qrUrl);
  const expiresAtMs = Date.parse(session.expiresAt);

  React.useEffect(() => {
    if (session.status === "completed") { router.push("/orders?success=1"); return; }
    if (session.status === "expired") return;
    let cancelled = false;
    const confirm = async () => {
      try {
        await apiFetch("/api/checkout/confirm", { method: "POST", body: JSON.stringify({ sessionId }) });
        return true;
      } catch {
        // Not paid yet, unless the payment was cancelled elsewhere (the demo phone page): then stop waiting.
        const latest = await apiFetch<BankSession>(`/api/checkout/bank-session?session_id=${encodeURIComponent(sessionId)}`).catch(() => null);
        if (latest?.status === "expired" && !cancelled) { cancelled = true; setExpired(true); }
        return false;
      }
    };
    pollUntil(confirm, { intervalMs: POLL_MS, maxMs: Math.max(0, expiresAtMs - Date.now()), isCancelled: () => cancelled }).then((paid) => {
      if (cancelled) return;
      if (paid) router.push("/orders?success=1");
      else setExpired(true);
    });
    return () => { cancelled = true; };
  }, [sessionId, session.status, expiresAtMs, router]);

  // Frees the artwork at once and goes back to pick another method, instead of waiting out the 13-minute hold.
  async function cancelPayment() {
    setCancelling(true);
    setCancelError(null);
    try {
      await apiFetch("/api/checkout/cancel", { method: "POST", body: JSON.stringify({ sessionId }) });
      router.push("/checkout");
    } catch {
      setCancelError("Couldn't cancel this payment. Please try again.");
      setCancelling(false);
    }
  }

  if (expired) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-xl border border-border bg-surface p-8 text-center shadow-lg backdrop-blur-xl">
        <p className="text-h3 text-foreground">This payment is closed</p>
        <p className="text-body-sm text-muted-foreground">Please do not transfer money for this order any more. Check out again to get a new code.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild variant="outline"><Link href="/checkout">Back to checkout</Link></Button>
          <Button asChild variant="outline"><Link href="/orders">View my orders</Link></Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-5 rounded-xl border border-border bg-surface p-6 text-center shadow-lg backdrop-blur-xl sm:p-8">
      <h1 className="font-display text-h2 text-foreground">Pay by bank transfer</h1>
      {qrUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qrUrl} alt={session.demoPayUrl ? "Demo QR code: scan with your phone camera" : "VietQR code for your bank transfer"} className="size-64 rounded-lg bg-white p-3 shadow-md" />
      ) : null}
      {session.demoPayUrl ? (
        <p className="text-body-sm font-medium text-foreground">
          DEMO: scan with your phone camera (same Wi-Fi), then press Confirm.{" "}
          <a href={session.demoPayUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">Open the demo page here</a>
        </p>
      ) : null}
      <dl className="grid w-full grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-border px-4 py-4 text-left text-body">
        <dt className="text-muted-foreground">Bank</dt>
        <dd className="font-medium text-foreground">{session.bank}</dd>
        <dt className="text-muted-foreground">Account number</dt>
        <dd className="font-mono font-medium text-foreground">{session.account}</dd>
        <dt className="text-muted-foreground">Amount</dt>
        <dd className="font-medium text-foreground">{formatVnd(session.amountVnd)}</dd>
        <dt className="text-muted-foreground">Transfer content</dt>
        <dd className="font-mono font-medium text-foreground">{session.code}</dd>
        <dt className="text-muted-foreground">Pay before</dt>
        <dd className="font-medium text-foreground">{new Date(expiresAtMs).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</dd>
      </dl>
      <p className="text-body-sm text-muted-foreground">Scan the code with your banking app, or transfer the exact amount with exactly this content. This page updates by itself once the payment arrives.</p>
      {cancelError ? <p role="alert" className="text-body-sm text-destructive-foreground">{cancelError}</p> : null}
      <div className="flex w-full flex-wrap justify-center gap-2">
        <Button asChild variant="outline"><Link href="/orders">Back to my orders</Link></Button>
        <Button type="button" variant="ghost" onClick={cancelPayment} disabled={cancelling}>{cancelling ? "Cancelling…" : "Cancel and choose another method"}</Button>
      </div>
    </div>
  );
}
