import { expect, it } from "vitest";
import { summarizeCart } from "./checkout-summary";

it("has no discount when there is no sale", () => {
  expect(summarizeCart([{ price: 500 }, { price: 250 }])).toEqual({ subtotal: 750, discount: 0, discountPercent: null, total: 750 });
});

it("reports the original sum, what the sale took off and the sale total", () => {
  const items = [
    { price: 900, originalPrice: 1000, discountPercent: 10 },
    { price: 90, originalPrice: 100, discountPercent: 10 },
  ];
  expect(summarizeCart(items)).toEqual({ subtotal: 1100, discount: 110, discountPercent: 10, total: 990 });
});

it("does not leak float noise into the money lines", () => {
  const out = summarizeCart([{ price: 0.1, originalPrice: 0.3, discountPercent: 67 }, { price: 0.2, originalPrice: 0.6, discountPercent: 67 }]);
  expect(out.subtotal).toBe(0.9);
  expect(out.total).toBe(0.3);
  expect(out.discount).toBe(0.6);
});

it("is all zeros for an empty cart", () => {
  expect(summarizeCart([])).toEqual({ subtotal: 0, discount: 0, discountPercent: null, total: 0 });
});
