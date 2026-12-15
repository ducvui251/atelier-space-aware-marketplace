import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AddressFormView, AddressListView, emptyAddressForm } from "./AddressBook";
import type { SavedAddress } from "@/lib/address-book";

beforeEach(() => vi.stubGlobal("React", React));

const home: SavedAddress = { id: "a1", label: "Home", fullName: "Vu Duck", phone: "0901234567", address: "1 Main St", city: "Hue", postalCode: "49000", country: "VN", isDefault: true, contactEmail: "vu@example.org" };
const office: SavedAddress = { ...home, id: "a2", label: "Office", city: "Da Nang", isDefault: false, contactEmail: undefined };
const noop = () => {};
const list = (addresses: SavedAddress[], extra: Partial<React.ComponentProps<typeof AddressListView>> = {}) =>
  renderToStaticMarkup(<AddressListView addresses={addresses} busyId={null} error={null} onAdd={noop} onEdit={noop} onDelete={noop} onMakeDefault={noop} {...extra} />);

describe("AddressListView", () => {
  it("lists each address with the recipient, phone, contact e-mail and a Default badge on the default one", () => {
    const html = list([home, office]);
    for (const text of ["Home", "Office", "Vu Duck", "0901234567", "vu@example.org", "1 Main St, Hue, 49000, VN"]) expect(html).toContain(text);
    expect(html.match(/>Default</g)).toHaveLength(1);
  });

  it("offers Set as default only on the addresses that are not the default", () => {
    const html = list([home, office]);
    expect(html.match(/Set as default/g)).toHaveLength(1);
    expect(html.match(/>Edit</g)).toHaveLength(2);
    expect(html.match(/>Delete</g)).toHaveLength(2);
  });

  it("invites the first address when there is none, and stops offering Add at 10", () => {
    expect(list([])).toContain("No saved addresses yet");
    expect(list([])).toContain("Add an address");
    const ten = Array.from({ length: 10 }, (_, i) => ({ ...office, id: `x${i}` }));
    const html = list(ten);
    expect(html).not.toContain("Add an address");
    expect(html).toContain("up to 10");
  });

  it("disables the buttons of the address being changed and shows a failure", () => {
    const html = list([home], { busyId: "a1", error: "Address not found" });
    expect(html).toMatch(/<button[^>]*\sdisabled=""[^>]*>Delete/);
    expect(html).toContain("Address not found");
  });
});

describe("AddressFormView", () => {
  const form = (values = emptyAddressForm(), extra: Partial<React.ComponentProps<typeof AddressFormView>> = {}) =>
    renderToStaticMarkup(<AddressFormView values={values} errors={{}} busy={false} editing={false} onChange={noop} onSubmit={noop} onCancel={noop} {...extra} />);

  it("asks for the recipient, phone, optional e-mail and the address, with the country as a list of names", () => {
    const html = form();
    for (const label of ["Label", "Full name", "Phone number", "E-mail for delivery updates", "Country", "State / province", "City", "Postal code", "Address"]) expect(html).toContain(label);
    expect(html).toContain('aria-label="Country"');
    expect(html).toContain("Select…");
    expect(form({ ...emptyAddressForm(), country: "VN" })).toContain(">Vietnam<");
    expect(html.indexOf(">Address<")).toBeGreaterThan(html.indexOf(">Postal code<")); // the street comes last
    expect(html).toContain("Make this my default address");
  });

  it("starts a new address with the account's own phone and e-mail already in, and nothing else filled", () => {
    expect(emptyAddressForm({ phone: "0901234567", email: "vui1@gmail.com" })).toEqual({ ...emptyAddressForm(), phone: "0901234567", contactEmail: "vui1@gmail.com" });
    const html = form(emptyAddressForm({ phone: "0901234567", email: "vui1@gmail.com" }));
    expect(html).toContain('value="0901234567"');
    expect(html).toContain('value="vui1@gmail.com"');
    expect(emptyAddressForm({})).toEqual(emptyAddressForm()); // an account without a phone just leaves the box empty
  });

  it("shows field errors and a busy save button", () => {
    const html = form(emptyAddressForm(), { errors: { city: "Required" }, busy: true });
    expect(html).toContain("Required");
    expect(html).toMatch(/<button[^>]*\sdisabled=""[^>]*>Saving…/);
  });

  it("titles itself for adding or editing", () => {
    expect(form()).toContain("New address");
    expect(form(emptyAddressForm(), { editing: true })).toContain("Edit address");
  });
});
