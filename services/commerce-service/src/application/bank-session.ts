import { buildVietQrUrl } from "../infrastructure/sepay.ts";

export interface BankSessionView { bank: string; account: string; code: string; amountVnd: number; qrUrl: string; expiresAt: string; status: "open" | "completed" | "expired"; demoPayUrl?: string; }

/** The bank-transfer page's data: the QR is rebuilt from our own config, the deadline is the session's creation time plus the checkout window. */
export function bankSessionView(input: { key: string; status: BankSessionView["status"]; amountVnd: number | null; createdAt: Date; windowMinutes: number; account?: string; bank?: string; demoBaseUrl?: string }): BankSessionView | null {
  if (!input.account || !input.bank || !input.amountVnd) return null;
  const code = input.key.replace(/^bank_/, "");
  return {
    bank: input.bank,
    account: input.account,
    code,
    amountVnd: input.amountVnd,
    qrUrl: buildVietQrUrl({ account: input.account, bank: input.bank, amountVnd: input.amountVnd, code }),
    expiresAt: new Date(input.createdAt.getTime() + input.windowMinutes * 60_000).toISOString(),
    status: input.status,
    ...(input.demoBaseUrl ? { demoPayUrl: `${input.demoBaseUrl.replace(/\/$/, "")}/pay/demo?code=${code}` } : {}),
  };
}
