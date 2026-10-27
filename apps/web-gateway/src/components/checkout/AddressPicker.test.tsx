import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AddressPickerView } from "./AddressPicker";
import type { SavedAddress } from "@/lib/address-book";

beforeEach(() => vi.stubGlobal("React", React));

const home: SavedAddress = { id: "a1", label: "Home", fullName: "Vu Duck", phone: "0901234567", address: "1 Main St", city: "Hue", postalCode: "49000", country: "VN", isDefault: true };
const office: SavedAddress = { ...home, id: "a2", label: "Office", city: "Da Nang", isDefault: false };
const view = (selected: string, addresses = [home, office]) => renderToStaticMarkup(<AddressPickerView addresses={addresses} selected={selected} onSelect={() => {}} />);

describe("AddressPickerView", () => {
  it("renders nothing when the customer has no saved address (the plain form is shown instead)", () => {
    expect(view("new", [])).toBe("");
  });

  it("lists the saved addresses as radio options and ends with the choice of a new one", () => {
    const html = view("a1");
    expect(html.match(/type="radio"/g)).toHaveLength(3);
    for (const text of ["Home", "Office", "Vu Duck", "0901234567", "1 Main St, Hue, 49000, VN", "Use a new address"]) expect(html).toContain(text);
    expect(html.indexOf("Office")).toBeLessThan(html.indexOf("Use a new address"));
  });

  it("marks the default and selects exactly the chosen option", () => {
    const html = view("a2");
    expect(html.match(/>Default</g)).toHaveLength(1);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toMatch(/value="a2"[^>]*checked=""|checked=""[^>]*value="a2"/);
  });

  it("selects the new-address option when asked", () => {
    expect(view("new")).toMatch(/value="new"[^>]*checked=""|checked=""[^>]*value="new"/);
  });
});
