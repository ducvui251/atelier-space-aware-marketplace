import { describe, expect, it } from "vitest";
import { PricingSettingsUpdateSchema, SiteBannerUpdateSchema, applyLiveSale, applySale, effectivePrice, isSaleActive, pricingStatus, type SaleSettings } from "./pricing.ts";

const sale: SaleSettings = { enabled: true, discountPercent: 10, startsAt: "2026-10-10T00:00:00.000Z", endsAt: "2026-10-20T00:00:00.000Z" };
const at = (iso: string) => new Date(iso);

describe("isSaleActive", () => {
  it("is on exactly at startsAt", () => expect(isSaleActive(sale, at("2026-10-10T00:00:00.000Z"))).toBe(true));
  it("is on 1 ms before endsAt", () => expect(isSaleActive(sale, at("2026-10-19T23:59:59.999Z"))).toBe(true));
  it("is off exactly at endsAt", () => expect(isSaleActive(sale, at("2026-10-20T00:00:00.000Z"))).toBe(false));
  it("is off before startsAt", () => expect(isSaleActive(sale, at("2026-10-09T23:59:59.999Z"))).toBe(false));
  it("is off when disabled", () => expect(isSaleActive({ ...sale, enabled: false }, at("2026-10-15T00:00:00.000Z"))).toBe(false));
  it("is off when there is no sale", () => expect(isSaleActive(null, at("2026-10-15T00:00:00.000Z"))).toBe(false));
});

describe("effectivePrice", () => {
  it("takes 10% off 1000", () => expect(effectivePrice(1000, 10)).toBe(900));
  it("rounds 19.99 at 15% to two decimals", () => expect(effectivePrice(19.99, 15)).toBe(16.99));
  it("never rounds a positive price down to zero", () => expect(effectivePrice(0.01, 90)).toBe(0.01));
});

describe("applySale", () => {
  const live = at("2026-10-15T00:00:00.000Z");
  it("leaves the artwork untouched when no sale is active", () => {
    const result = applySale({ price: 1000 }, null, live);
    expect(result).toEqual({ price: 1000 });
    expect("originalPrice" in result).toBe(false);
  });
  it("sets price, originalPrice and discountPercent when active", () => {
    expect(applySale({ price: 1000, title: "x" }, sale, live)).toEqual({ price: 900, title: "x", originalPrice: 1000, discountPercent: 10 });
  });
});

describe("PricingSettingsUpdateSchema", () => {
  const base = { enabled: true, discountPercent: 10, startsAt: "2026-10-10T00:00:00.000Z", endsAt: "2026-10-20T00:00:00.000Z" };
  it("rejects 0 and 91", () => {
    expect(PricingSettingsUpdateSchema.safeParse({ ...base, discountPercent: 0 }).success).toBe(false);
    expect(PricingSettingsUpdateSchema.safeParse({ ...base, discountPercent: 91 }).success).toBe(false);
  });
  it("accepts 1 and 90", () => {
    expect(PricingSettingsUpdateSchema.safeParse({ ...base, discountPercent: 1 }).success).toBe(true);
    expect(PricingSettingsUpdateSchema.safeParse({ ...base, discountPercent: 90 }).success).toBe(true);
  });
  it("rejects endsAt that is not after startsAt", () => {
    expect(PricingSettingsUpdateSchema.safeParse({ ...base, endsAt: base.startsAt }).success).toBe(false);
  });
});

describe("SiteBannerUpdateSchema", () => {
  it("rejects 141 characters and accepts 140", () => {
    expect(SiteBannerUpdateSchema.safeParse({ enabled: true, text: "a".repeat(141) }).success).toBe(false);
    expect(SiteBannerUpdateSchema.safeParse({ enabled: true, text: "a".repeat(140) }).success).toBe(true);
  });
});

describe("pricingStatus", () => {
  it("is scheduled before start, live inside, off after end or when disabled", () => {
    expect(pricingStatus(sale, at("2026-10-09T00:00:00.000Z"))).toBe("scheduled");
    expect(pricingStatus(sale, at("2026-10-15T00:00:00.000Z"))).toBe("live");
    expect(pricingStatus(sale, at("2026-10-21T00:00:00.000Z"))).toBe("off");
    expect(pricingStatus({ ...sale, enabled: false }, at("2026-10-15T00:00:00.000Z"))).toBe("off");
  });
});

describe("applyLiveSale", () => {
  const now = new Date("2026-10-15T00:00:00.000Z");
  it("returns the items unchanged and reports the error when the sale lookup fails", async () => {
    const errors: unknown[] = [];
    const items = [{ price: 100 }];
    const result = await applyLiveSale(items, async () => { throw new Error("relation does not exist"); }, now, (error) => errors.push(error));
    expect(result).toBe(items);
    expect(errors).toHaveLength(1);
  });
  it("applies the sale when the lookup succeeds", async () => {
    const result = await applyLiveSale([{ price: 1000 }], async () => sale, now);
    expect(result).toEqual([{ price: 900, originalPrice: 1000, discountPercent: 10 }]);
  });
});
