/** Only SePay's QR image host is rendered: the `qr` value arrives in a URL query, so anything else is ignored. */
export function safeQrUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname === "qr.sepay.vn" ? url.toString() : null;
  } catch {
    return null;
  }
}

export interface BankSession { bank: string; account: string; code: string; amountVnd: number; qrUrl: string; expiresAt: string; status: "open" | "completed" | "expired"; demoPayUrl?: string; }

export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("vi-VN").format(amount)} ₫`;
}

/** Calls `check` every `intervalMs` until it answers true (paid) or `maxMs` passes. Errors count as "not yet". */
export async function pollUntil(
  check: () => Promise<boolean>,
  { intervalMs, maxMs, sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)), isCancelled = () => false }:
    { intervalMs: number; maxMs: number; sleep?: (ms: number) => Promise<void>; isCancelled?: () => boolean },
): Promise<boolean> {
  for (let waited = 0; waited <= maxMs && !isCancelled(); waited += intervalMs) {
    if (await check().catch(() => false)) return true;
    await sleep(intervalMs);
  }
  return false;
}
