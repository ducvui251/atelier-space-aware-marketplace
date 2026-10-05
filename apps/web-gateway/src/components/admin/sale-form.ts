import { effectivePrice } from "@atelier/contracts";
import { formatPrice } from "@/lib/utils";

export type SaleFormValues = { percent: string; startsAt: string; endsAt: string };
export type SaleFormErrors = { percent?: string; startsAt?: string; endsAt?: string };

const percentOk = (value: string) => {
  const n = Number(value);
  return value.trim() !== "" && Number.isFinite(n) && n >= 1 && n <= 90;
};

export function validateSaleForm({ percent, startsAt, endsAt }: SaleFormValues): SaleFormErrors {
  const errors: SaleFormErrors = {};
  if (!percentOk(percent)) errors.percent = "Enter a number from 1 to 90";
  if (!startsAt) errors.startsAt = "Choose a start";
  if (!endsAt) errors.endsAt = "Choose an end";
  if (startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) errors.endsAt = "End must be after start";
  return errors;
}

/** What a $1,000 work costs under this percent; empty while the percent is invalid. */
export function previewText(percent: string): string {
  if (!percentOk(percent)) return "";
  return `A ${formatPrice(1000, "USD")} artwork will cost ${formatPrice(effectivePrice(1000, Number(percent)), "USD")}`;
}

export function toPayload(values: SaleFormValues, enabled: boolean) {
  return { enabled, discountPercent: Number(values.percent), startsAt: new Date(values.startsAt).toISOString(), endsAt: new Date(values.endsAt).toISOString() };
}

/** ISO instant -> value for <input type="datetime-local"> in the viewer's own time zone. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
