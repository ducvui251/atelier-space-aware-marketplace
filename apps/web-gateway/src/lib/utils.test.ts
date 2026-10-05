import { describe, expect, it } from "vitest";
import { formatPrice } from "./utils";

describe("formatPrice", () => {
  it("keeps whole-dollar prices without cents", () => expect(formatPrice(1000, "USD")).toBe("$1,000"));
  it("shows cents when the price has them, so the display matches the charge", () => {
    expect(formatPrice(16.99, "USD")).toBe("$16.99");
    expect(formatPrice(21.3, "USD")).toBe("$21.30");
    expect(formatPrice(1092.25, "USD")).toBe("$1,092.25");
  });
});
