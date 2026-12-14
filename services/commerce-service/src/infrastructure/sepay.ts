import { timingSafeEqual } from "node:crypto";

export function buildVietQrUrl(input: { account: string; bank: string; amountVnd: number; code: string }): string {
  const q = (v: string | number) => encodeURIComponent(String(v));
  return `https://qr.sepay.vn/img?acc=${q(input.account)}&bank=${q(input.bank)}&amount=${q(input.amountVnd)}&des=${q(input.code)}`;
}

/** SePay sends `Authorization: Apikey <key>`; compared in constant time. */
export function verifySepayAuth(header: string | undefined, apiKey: string): boolean {
  if (!header || !apiKey) return false;
  const expected = Buffer.from(`Apikey ${apiKey}`);
  const actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export interface SepayPayload { id: number | string; transferType: string; transferAmount: number; content?: string | null; code?: string | null }

/** An incoming transfer pays the order when it carries the order's code and covers the VND total (overpaying still counts). */
export function matchSepayTransfer(payload: SepayPayload, expected: { code: string; amountVnd: number }): boolean {
  if (payload.transferType !== "in") return false;
  const haystack = `${payload.content ?? ""} ${payload.code ?? ""}`.toUpperCase();
  return haystack.includes(expected.code.toUpperCase()) && Number(payload.transferAmount) >= expected.amountVnd;
}
