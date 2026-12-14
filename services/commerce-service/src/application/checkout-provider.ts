import type { PaymentMethod } from "@atelier/contracts";

export type PaymentProvider = "stripe" | "momo" | "sepay" | "cod";

/** Which provider handles a checkout method; card/wallet stay on Stripe. */
export function planPayment(method: PaymentMethod): { provider: PaymentProvider; prefix: string } {
  switch (method) {
    case "momo": return { provider: "momo", prefix: "momo_" };
    case "bank_transfer": return { provider: "sepay", prefix: "bank_" };
    case "cod": return { provider: "cod", prefix: "cod_" };
    default: return { provider: "stripe", prefix: "cs_" };
  }
}
