import { describe, expect, it } from "vitest";
import { AddressInputSchema, AddressUpdateSchema, MAX_ADDRESSES } from "./v1.ts";

const valid = { fullName: "Vu Duck", phone: "0901234567", address: "1 Main St", city: "Hue", postalCode: "49000", country: "vn" };

describe("AddressInputSchema", () => {
  it("accepts a complete address, trims it, and upper-cases the country code", () => {
    const parsed = AddressInputSchema.parse({ ...valid, fullName: "  Vu Duck  ", country: "vn", contactEmail: "vu@example.org" });
    expect(parsed.fullName).toBe("Vu Duck");
    expect(parsed.country).toBe("VN");
    expect(parsed.contactEmail).toBe("vu@example.org");
  });

  it("needs a name, phone, street, city, postal code and a 2-letter country", () => {
    for (const key of ["fullName", "phone", "address", "city", "postalCode"] as const) {
      expect(AddressInputSchema.safeParse({ ...valid, [key]: "   " }).success, key).toBe(false);
    }
    expect(AddressInputSchema.safeParse({ ...valid, country: "VNM" }).success).toBe(false);
    expect(AddressInputSchema.safeParse({ ...valid, country: "" }).success).toBe(false);
  });

  it("the contact e-mail is optional but must look like one", () => {
    expect(AddressInputSchema.safeParse(valid).success).toBe(true);
    expect(AddressInputSchema.safeParse({ ...valid, contactEmail: "" }).success).toBe(true);
    expect(AddressInputSchema.safeParse({ ...valid, contactEmail: "not-an-email" }).success).toBe(false);
  });

  it("bounds every text field and ignores unknown keys", () => {
    expect(AddressInputSchema.safeParse({ ...valid, address: "x".repeat(301) }).success).toBe(false);
    expect(AddressInputSchema.safeParse({ ...valid, label: "x".repeat(41) }).success).toBe(false);
    expect("userId" in AddressInputSchema.parse({ ...valid, userId: "someone-else" })).toBe(false);
  });

  it("allows at most 10 saved addresses per customer", () => {
    expect(MAX_ADDRESSES).toBe(10);
  });
});

describe("AddressUpdateSchema", () => {
  it("accepts a partial change but not an empty one", () => {
    expect(AddressUpdateSchema.safeParse({ city: "Da Nang" }).success).toBe(true);
    expect(AddressUpdateSchema.safeParse({ isDefault: true }).success).toBe(true);
    expect(AddressUpdateSchema.safeParse({}).success).toBe(false);
  });

  it("still refuses a blank required field", () => {
    expect(AddressUpdateSchema.safeParse({ city: "  " }).success).toBe(false);
  });
});
