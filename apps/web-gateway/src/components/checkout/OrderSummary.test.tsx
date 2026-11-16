import { expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.stubGlobal("React", React);
vi.mock("@/components/artwork/ArtworkImage", () => ({ ArtworkImage: ({ alt }: { alt: string }) => <span>{alt}</span> }));
import { OrderSummary } from "./OrderSummary";

const piece = {
  id: "a1", title: "Blue Hour", artist: "Mira Voss", currency: "USD", price: 900, originalPrice: 1000, discountPercent: 10,
  widthCm: 60, heightCm: 80, medium: "oil on canvas", style: ["Abstract", "Landscape"], year: 2023, editionType: "original", imageUrl: "/x.jpg",
} as never;
const plain = { ...(piece as object), id: "a2", title: "Quiet Room", price: 100, originalPrice: undefined, discountPercent: undefined, style: [], year: 0, editionType: "limited-edition" } as never;
const render = (items: never[], shippingLabel = "$35.00", orderTotal = 935) => renderToStaticMarkup(<OrderSummary items={items} shippingLabel={shippingLabel} orderTotal={orderTotal} />);

it("describes each artwork: title, artist, genres, medium, size, year and edition", () => {
  const html = render([piece]);
  for (const text of ["Blue Hour", "Mira Voss", "Abstract", "Landscape", "oil on canvas", "60 × 80 cm", "2023", "Original"]) expect(html).toContain(text);
});

it("shows the original subtotal, the discount, shipping and the total", () => {
  const html = render([piece]);
  expect(html).toMatch(/Subtotal<\/dt><dd[^>]*>\$1,000</);
  expect(html).toMatch(/Discount \(−10%\)<\/dt><dd[^>]*>−\$100</);
  expect(html).toMatch(/Shipping<\/dt><dd[^>]*>\$35\.00</);
  expect(html).toMatch(/Total<\/span><span[^>]*>\$935</);
  expect(html).not.toContain("Tax");
});

it("has no Discount row without a sale, and no stray separators for missing genre/year", () => {
  const html = render([plain], "Enter postal code", 100);
  expect(html).not.toContain("Discount");
  expect(html).toContain("Enter postal code");
  expect(html).toContain("Limited edition");
  expect(html).not.toMatch(/·\s*·|· <|>\s*·/);
});

it("counts items in the summary line", () => {
  expect(render([piece])).toContain("1 item<");
  expect(render([piece, plain])).toContain("2 items<");
});
