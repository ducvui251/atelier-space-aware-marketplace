import { expect, it } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";

vi.stubGlobal("React", React);
import { PriceDisplay } from "./PriceDisplay";

it("renders only the price when there is no sale", () => {
  const html = renderToStaticMarkup(<PriceDisplay price={1000} currency="USD" />);
  expect(html).toContain("$1,000");
  expect(html).not.toContain("line-through");
  expect(html).not.toContain("%");
});

it("shows the old price struck through, the new price and the percent when on sale", () => {
  const html = renderToStaticMarkup(<PriceDisplay price={900} currency="USD" originalPrice={1000} discountPercent={10} />);
  expect(html).toContain("$900");
  expect(html).toMatch(/line-through[^>]*>\$1,000/);
  expect(html).toContain("-10%");
});
