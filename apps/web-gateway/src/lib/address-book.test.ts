import { describe, expect, it } from "vitest";
import { NEW_ADDRESS, describeAddress, initialSelection, isSavedAlready, toCheckoutValues, type SavedAddress } from "./address-book";

const home: SavedAddress = { id: "a1", label: "Home", fullName: "Vu Duck", phone: "0901", address: "1 Main St", city: "Hue", state: "", postalCode: "49000", country: "VN", isDefault: false };
const office: SavedAddress = { ...home, id: "a2", label: "Office", city: "Da Nang", isDefault: true, contactEmail: "vu@example.org" };

describe("initialSelection", () => {
  it("preselects the default address, else the first one, else a new address", () => {
    expect(initialSelection([home, office])).toBe("a2");
    expect(initialSelection([home])).toBe("a1");
    expect(initialSelection([])).toBe(NEW_ADDRESS);
  });
});

describe("toCheckoutValues", () => {
  it("fills exactly the fields the checkout form posts, leaving the optional state empty rather than missing", () => {
    expect(toCheckoutValues(office)).toEqual({ fullName: "Vu Duck", address: "1 Main St", city: "Da Nang", postalCode: "49000", country: "VN", state: "", phone: "0901" });
  });
});

describe("describeAddress", () => {
  it("is one readable line without empty parts", () => {
    expect(describeAddress(home)).toBe("1 Main St, Hue, 49000, VN");
    expect(describeAddress({ ...home, state: "TTH" })).toBe("1 Main St, Hue, TTH, 49000, VN");
  });
});

describe("isSavedAlready", () => {
  it("recognises an address typed at checkout that the customer already has (case and spacing aside)", () => {
    expect(isSavedAlready([home], { ...toCheckoutValues(home), city: "  hue ", fullName: "VU DUCK" })).toBe(true);
  });

  it("is false for a different street, city, postal code or recipient, and for an empty book", () => {
    expect(isSavedAlready([home], { ...toCheckoutValues(home), address: "2 Other St" })).toBe(false);
    expect(isSavedAlready([home], { ...toCheckoutValues(home), postalCode: "10000" })).toBe(false);
    expect(isSavedAlready([home], { ...toCheckoutValues(home), phone: "0999" })).toBe(false);
    expect(isSavedAlready([], toCheckoutValues(home))).toBe(false);
  });
});
