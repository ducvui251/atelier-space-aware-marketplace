import type { Address } from "@atelier/contracts";

export type SavedAddress = Address;

/** The "use a new address" choice at checkout (saved addresses are chosen by their id). */
export const NEW_ADDRESS = "new";

/** Checkout starts on the customer's default address; with none saved the plain form is shown. */
export function initialSelection(addresses: SavedAddress[]): string {
  return addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? NEW_ADDRESS;
}

/** The fields the checkout form posts, taken from a saved address. */
export function toCheckoutValues(address: SavedAddress) {
  return {
    fullName: address.fullName,
    address: address.address,
    city: address.city,
    postalCode: address.postalCode,
    country: address.country,
    state: address.state ?? "",
    phone: address.phone,
  };
}

/** One line for lists: street, city, state (if any), postal code, country. */
export function describeAddress(address: SavedAddress): string {
  return [address.address, address.city, address.state, address.postalCode, address.country].filter(Boolean).join(", ");
}

const norm = (value: string | undefined) => (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** Whether the address typed at checkout is one the customer already saved, so "save this address" never makes a duplicate. */
export function isSavedAlready(saved: SavedAddress[], values: ReturnType<typeof toCheckoutValues>): boolean {
  return saved.some((a) => (["fullName", "address", "city", "postalCode", "country", "state", "phone"] as const).every((key) => norm(a[key]) === norm(values[key])));
}
