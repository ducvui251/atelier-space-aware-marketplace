import { randomBytes } from "node:crypto";

/** Converts an order amount to whole VND for MoMo/SePay, rounding up so the buyer never underpays. */
export function toVnd(amount: number, currency: string, rate = Number(process.env.USD_VND_RATE ?? 25000)): number {
  if (currency === "VND") return Math.ceil(amount);
  if (currency === "USD") return Math.ceil(amount * rate);
  throw new Error("Unsupported currency");
}

/** Unique transfer-content code a buyer types into the bank transfer, matched later by the SePay webhook. */
export function newBankCode(): string {
  return `ATL${randomBytes(4).toString("hex").toUpperCase()}`;
}

/** Stripe checkout session ids start with `cs_`; MoMo/bank/COD sessions use their own prefixes. */
export function isStripeSession(id: string): boolean {
  return id.startsWith("cs_");
}
