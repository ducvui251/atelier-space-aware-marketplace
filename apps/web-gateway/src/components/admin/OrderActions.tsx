"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/client/api";
import type { Order } from "@atelier/contracts";

type Status = Order["status"];
export type Address = { fullName: string; address: string; city: string; state: string; postalCode: string; country: string; phone: string };
export type Mode = "idle" | "confirm-cancel" | "confirm-delete" | "edit-address";
export type OrderActionsState = { mode: Mode; busy: boolean; error: string | null; address: Address };

/** What the buttons offer by order status; the commerce service enforces the real rules (paid, payment window) and explains a refusal. */
export function orderCapabilities(status: Status): { cancel: boolean; delete: boolean; editAddress: boolean } {
  const unpaid = status === "pending" || status === "confirmed";
  return { cancel: unpaid, delete: unpaid || status === "cancelled", editAddress: unpaid || status === "paid" };
}

const FIELDS: { key: keyof Address; label: string; required: boolean }[] = [
  { key: "fullName", label: "Full name", required: true },
  { key: "address", label: "Address", required: true },
  { key: "city", label: "City", required: true },
  { key: "state", label: "State / province", required: false },
  { key: "postalCode", label: "Postal code", required: true },
  { key: "country", label: "Country (2 letters)", required: true },
  { key: "phone", label: "Phone", required: true },
];

/** Hook-free so the markup can be tested. */
export function OrderActionsView({ caps, state, onMode, onAddress, onCancelOrder, onDeleteOrder, onSaveAddress }: {
  caps: ReturnType<typeof orderCapabilities>;
  state: OrderActionsState;
  onMode: (mode: Mode) => void;
  onAddress: (key: keyof Address, value: string) => void;
  onCancelOrder: () => void;
  onDeleteOrder: () => void;
  onSaveAddress: () => void;
}) {
  const { mode, busy, error, address } = state;
  const none = !caps.cancel && !caps.delete && !caps.editAddress;
  const complete = FIELDS.every((field) => !field.required || address[field.key].trim());
  return (
    <div className="flex flex-col gap-3">
      {none ? <p className="text-body-sm text-muted-foreground">This order can no longer be changed (it was paid and shipped).</p> : null}

      {mode === "edit-address" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map((field) => (
            <label key={field.key} className={`flex flex-col gap-1 ${field.key === "address" ? "sm:col-span-2" : ""}`}>
              <span className="text-caption font-medium text-muted-foreground">{field.label}</span>
              <Input value={address[field.key]} onChange={(event) => onAddress(field.key, event.target.value)} className="h-9" />
            </label>
          ))}
          <div className="flex gap-2 sm:col-span-2">
            <Button size="sm" disabled={busy || !complete} onClick={onSaveAddress}>{busy ? "Saving…" : "Save address"}</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onMode("idle")}>Cancel</Button>
          </div>
        </div>
      ) : mode === "confirm-cancel" || mode === "confirm-delete" ? (
        <div className="rounded-md border border-destructive/40 bg-destructive-soft px-3 py-3">
          <p className="text-body-sm text-destructive-foreground">
            {mode === "confirm-delete"
              ? "Deleting removes this order and its payment records for good. This cannot be undone. Paid orders are refused."
              : "Cancelling closes this order; the buyer will see it as cancelled. Paid orders are refused."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="border-destructive/50 text-destructive-foreground hover:bg-destructive-soft" disabled={busy} onClick={mode === "confirm-delete" ? onDeleteOrder : onCancelOrder}>
              {busy ? (mode === "confirm-delete" ? "Deleting…" : "Cancelling…") : mode === "confirm-delete" ? "Delete permanently" : "Cancel the order"}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onMode("idle")}>Back</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {caps.editAddress ? <Button size="sm" variant="secondary" onClick={() => onMode("edit-address")}>Edit address</Button> : null}
          {caps.cancel ? <Button size="sm" variant="outline" className="text-destructive-foreground" onClick={() => onMode("confirm-cancel")}>Cancel order</Button> : null}
          {caps.delete ? <Button size="sm" variant="ghost" className="text-destructive-foreground" onClick={() => onMode("confirm-delete")}>Delete order</Button> : null}
        </div>
      )}
      {error ? <p role="alert" className="text-caption text-destructive-foreground">{error}</p> : null}
    </div>
  );
}

const fromOrder = (address: Partial<Address> | undefined): Address => ({
  fullName: address?.fullName ?? "", address: address?.address ?? "", city: address?.city ?? "", state: address?.state ?? "",
  postalCode: address?.postalCode ?? "", country: address?.country ?? "", phone: address?.phone ?? "",
});

export function OrderActions({ order, onChanged }: { order: Pick<Order, "id" | "status" | "shippingAddress">; onChanged: (outcome: "updated" | "removed") => void }) {
  const [state, setState] = React.useState<OrderActionsState>({ mode: "idle", busy: false, error: null, address: fromOrder(order.shippingAddress) });
  const patch = (next: Partial<OrderActionsState>) => setState((current) => ({ ...current, ...next }));

  async function run(request: () => Promise<unknown>, outcome: "updated" | "removed") {
    patch({ busy: true, error: null });
    try {
      await request();
      onChanged(outcome);
      patch({ busy: false, mode: "idle" });
    } catch (error) {
      patch({ busy: false, error: error instanceof Error ? error.message : "That didn't work. Try again." });
    }
  }
  const url = `/api/admin/orders/${encodeURIComponent(order.id)}`;

  return (
    <OrderActionsView
      caps={orderCapabilities(order.status)}
      state={state}
      onMode={(mode) => patch({ mode, error: null })}
      onAddress={(key, value) => setState((current) => ({ ...current, address: { ...current.address, [key]: value } }))}
      onCancelOrder={() => void run(() => apiFetch(`${url}/cancel`, { method: "POST" }), "updated")}
      onDeleteOrder={() => void run(() => apiFetch(url, { method: "DELETE" }), "removed")}
      onSaveAddress={() => void run(() => apiFetch(url, { method: "PATCH", body: JSON.stringify({ shippingAddress: { ...state.address, state: state.address.state.trim() || undefined } }) }), "updated")}
    />
  );
}
