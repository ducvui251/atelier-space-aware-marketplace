"use client";

import * as React from "react";
import { MapPin } from "lucide-react";
import { AddressInputSchema, MAX_ADDRESSES } from "@atelier/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RegionFields } from "@/components/checkout/RegionFields";
import { apiFetch } from "@/lib/client/api";
import { cn, ROUND_FIELDS } from "@/lib/utils";
import { useApiResource, useAuth } from "@/lib/client/hooks";
import { describeAddress, type SavedAddress } from "@/lib/address-book";

export type AddressFormValues = { label: string; fullName: string; phone: string; contactEmail: string; address: string; city: string; state: string; postalCode: string; country: string; isDefault: boolean };
/** A blank form; the account's own phone and e-mail go in ready-made, so a buyer who is happy with them types neither. */
export const emptyAddressForm = (account: { phone?: string; email?: string } = {}): AddressFormValues => ({ label: "", fullName: "", phone: account.phone ?? "", contactEmail: account.email ?? "", address: "", city: "", state: "", postalCode: "", country: "", isDefault: false });
const fromSaved = (a: SavedAddress): AddressFormValues => ({ label: a.label ?? "", fullName: a.fullName, phone: a.phone, contactEmail: a.contactEmail ?? "", address: a.address, city: a.city, state: a.state ?? "", postalCode: a.postalCode, country: a.country, isDefault: a.isDefault });

type FieldKey = Exclude<keyof AddressFormValues, "isDefault">;
const FIELDS: { key: FieldKey; label: string; wide?: boolean; maxLength?: number; placeholder?: string }[] = [
  { key: "label", label: "Label", placeholder: "Home, Office…" },
  { key: "fullName", label: "Full name" },
  { key: "phone", label: "Phone number" },
  { key: "contactEmail", label: "E-mail for delivery updates" },
  { key: "postalCode", label: "Postal code" },
  { key: "address", label: "Address", wide: true },
];

export function AddressListView({ addresses, busyId, error, onAdd, onEdit, onDelete, onMakeDefault }: {
  addresses: SavedAddress[];
  busyId: string | null;
  error: string | null;
  onAdd: () => void;
  onEdit: (address: SavedAddress) => void;
  onDelete: (address: SavedAddress) => void;
  onMakeDefault: (address: SavedAddress) => void;
}) {
  const full = addresses.length >= MAX_ADDRESSES;
  return (
    <div>
      {addresses.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-muted/30 px-5 py-6 text-center text-body-sm text-muted-foreground">No saved addresses yet. Save one here and pick it at checkout instead of typing it again.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {addresses.map((address) => (
            <li
              key={address.id}
              className={`rounded-xl border bg-background/40 p-5 transition-colors ${address.isDefault ? "border-primary/60" : "border-border hover:border-foreground/30"}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="grid size-8 place-items-center rounded-full bg-muted/60" aria-hidden>
                  <MapPin className="size-4 text-foreground" />
                </span>
                <span className="text-body font-medium text-foreground">{address.label || "Address"}</span>
                {address.isDefault ? <Badge variant="success">Default</Badge> : null}
              </div>
              <div className="mt-3 space-y-1 pl-10">
                <p className="text-body-sm text-foreground">{address.fullName} · {address.phone}</p>
                {address.contactEmail ? <p className="text-caption text-muted-foreground">{address.contactEmail}</p> : null}
                <p className="text-body-sm text-muted-foreground">{describeAddress(address)}</p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4 pl-10">
                <Button size="sm" variant="outline" disabled={busyId === address.id} onClick={() => onEdit(address)}>Edit</Button>
                {!address.isDefault ? <Button size="sm" variant="ghost" disabled={busyId === address.id} onClick={() => onMakeDefault(address)}>Set as default</Button> : null}
                <Button size="sm" variant="ghost" className="text-destructive-foreground" disabled={busyId === address.id} onClick={() => onDelete(address)}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {error ? <p role="alert" className="mt-3 text-body-sm text-destructive-foreground">{error}</p> : null}
      <div className="mt-5">
        {full ? (
          <p className="text-caption text-muted-foreground">You can save up to {MAX_ADDRESSES} addresses. Delete one to add another.</p>
        ) : (
          <Button variant="outline" onClick={onAdd} className="w-full border-dashed">Add an address</Button>
        )}
      </div>
    </div>
  );
}

export function AddressFormView({ values, errors, busy, editing, onChange, onSubmit, onCancel }: {
  values: AddressFormValues;
  errors: Partial<Record<FieldKey, string>>;
  busy: boolean;
  editing: boolean;
  onChange: (key: keyof AddressFormValues, value: string | boolean) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  return (
    <form
      onSubmit={(event) => { event.preventDefault(); onSubmit(); }}
      className={cn("rounded-2xl border border-border bg-background/40 p-5 [&_button]:rounded-full", ROUND_FIELDS)}
    >
      <p className="eyebrow">{editing ? "Edit address" : "New address"}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {FIELDS.map((field) => (
          <React.Fragment key={field.key}>
          {/* country, state and city come before the postal code */}
          {field.key === "postalCode" ? <RegionFields country={values.country} state={values.state} city={values.city} errors={errors} onChange={onChange} className="h-10" /> : null}
          <label className={`flex flex-col gap-1 ${field.wide ? "sm:col-span-2" : ""}`}>
            <span className="text-caption font-medium text-muted-foreground">{field.label}</span>
            <Input value={values[field.key]} maxLength={field.maxLength} placeholder={field.placeholder} aria-invalid={Boolean(errors[field.key])} onChange={(event) => onChange(field.key, event.target.value)} className="h-10" />
            {errors[field.key] ? <span className="text-caption text-destructive-foreground">{errors[field.key]}</span> : null}
          </label>
          </React.Fragment>
        ))}
      </div>
      <label className="mt-3 flex items-center gap-2 text-body-sm text-foreground">
        <input type="checkbox" checked={values.isDefault} onChange={(event) => onChange("isDefault", event.target.checked)} className="size-4" />
        Make this my default address
      </label>
      <div className="mt-4 flex gap-2">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save address"}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

/** First error per field from the shared schema, so the form says what the server would. */
function validate(values: AddressFormValues): Partial<Record<FieldKey, string>> {
  const parsed = AddressInputSchema.safeParse(values);
  if (parsed.success) return {};
  const errors: Partial<Record<FieldKey, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0] as FieldKey;
    if (key && !errors[key]) errors[key] = key !== "country" && !String(values[key] ?? "").trim() ? "Required" : issue.message;
  }
  return errors;
}

/** The customer's saved addresses on the account page: add, edit, delete, choose the default. Customers only. */
export function AddressBook() {
  const { currentUser } = useAuth();
  const { data, loading, error, refresh } = useApiResource<{ items: SavedAddress[] }>(currentUser?.role === "buyer" ? "/api/account/addresses" : null);
  const [editing, setEditing] = React.useState<SavedAddress | "new" | null>(null);
  const [values, setValues] = React.useState<AddressFormValues>(emptyAddressForm());
  const [errors, setErrors] = React.useState<Partial<Record<FieldKey, string>>>({});
  const [busy, setBusy] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [failure, setFailure] = React.useState<string | null>(null);

  if (currentUser?.role !== "buyer") return null;

  function open(target: SavedAddress | "new") {
    setEditing(target);
    setValues(target === "new" ? emptyAddressForm({ phone: currentUser?.phone, email: currentUser?.email }) : fromSaved(target));
    setErrors({});
    setFailure(null);
  }

  async function save() {
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    setFailure(null);
    try {
      const body = JSON.stringify(values);
      if (editing && editing !== "new") await apiFetch(`/api/account/addresses/${encodeURIComponent(editing.id)}`, { method: "PATCH", body });
      else await apiFetch("/api/account/addresses", { method: "POST", body });
      setEditing(null);
      refresh();
    } catch (caught) {
      setFailure(caught instanceof Error ? caught.message : "Couldn't save the address. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function change(address: SavedAddress, request: () => Promise<unknown>) {
    setBusyId(address.id);
    setFailure(null);
    try {
      await request();
      refresh();
    } catch (caught) {
      setFailure(caught instanceof Error ? caught.message : "That didn't work. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-labelledby="addresses-title">
      <p className="eyebrow text-muted-foreground">Delivery</p>
      <h2 id="addresses-title" className="mt-1 font-display text-h3 text-foreground">Delivery addresses</h2>
      <p className="mt-2 mb-6 text-body-sm text-muted-foreground">Saved addresses are offered at checkout, so you do not retype them.</p>
      {loading ? (
        <p className="text-body-sm text-muted-foreground">Loading your addresses…</p>
      ) : error ? (
        <p role="alert" className="text-body-sm text-destructive-foreground">Couldn&apos;t load your addresses: {error}</p>
      ) : editing ? (
        <>
          <AddressFormView values={values} errors={errors} busy={busy} editing={editing !== "new"} onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))} onSubmit={() => void save()} onCancel={() => setEditing(null)} />
          {failure ? <p role="alert" className="mt-3 text-body-sm text-destructive-foreground">{failure}</p> : null}
        </>
      ) : (
        <AddressListView
          addresses={data?.items ?? []}
          busyId={busyId}
          error={failure}
          onAdd={() => open("new")}
          onEdit={open}
          onDelete={(address) => void change(address, () => apiFetch(`/api/account/addresses/${encodeURIComponent(address.id)}`, { method: "DELETE" }))}
          onMakeDefault={(address) => void change(address, () => apiFetch(`/api/account/addresses/${encodeURIComponent(address.id)}`, { method: "PATCH", body: JSON.stringify({ isDefault: true }) }))}
        />
      )}
    </section>
  );
}
