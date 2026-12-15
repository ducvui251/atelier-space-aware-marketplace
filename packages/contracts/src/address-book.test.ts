import { describe, expect, it } from "vitest";
import { AddressInputSchema, AddressUpdateSchema, MAX_ADDRESSES } from "./v1.ts";

const valid = { fullName: "Vu Duck", phone: "0901234567", address: "1 Main St", city: "Hue", postalCode: "49000", country: "vn" };

describe("AddressInputSchema", () => {
  it("refuses values that cannot be delivered to, each with its own reason", () => {
    const reason = (patch: Record<string, string>) => AddressInputSchema.safeParse({ ...valid, ...patch }).error?.issues[0]?.message;
    expect(reason({ fullName: "1" })).toBe("Enter the recipient's full name");
    for (const phone of ["abc", "12345", "1".repeat(16), "09012x4567"]) expect(reason({ phone }), phone).toBe("Use a phone number with 8 to 15 digits");
    for (const phone of ["+84 901 234 567", "(028) 3822-1234"]) expect(reason({ phone }), phone).toBeUndefined();
    expect(reason({ address: "a" })).toBe("Enter the street and house number");
    expect(reason({ city: "12" })).toBe("Enter the city");
    for (const postalCode of ["1", "!!!!", "12345678901"]) expect(reason({ postalCode }), postalCode).toBe("Use 3 to 10 letters or digits");
    for (const postalCode of ["700000", "SW1A 1AA", "100-0001"]) expect(reason({ postalCode }), postalCode).toBeUndefined();
    expect(reason({ country: "ZZ" })).toBe("Choose a country");
  });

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
