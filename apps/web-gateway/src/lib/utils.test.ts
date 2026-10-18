import { describe, expect, it } from "vitest";
import { formatPrice, loginHref, safeNextPath } from "./utils";

describe("safeNextPath", () => {
  it("keeps a same-site path with its query and hash", () => {
    expect(safeNextPath("/cart")).toBe("/cart");
    expect(safeNextPath("/artworks/abc?x=1#y")).toBe("/artworks/abc?x=1#y");
    expect(safeNextPath("/orders?checkout=success")).toBe("/orders?checkout=success");
    expect(safeNextPath("/loginx")).toBe("/loginx");
    expect(safeNextPath("/%2F%2Fevil.com")).toBe("/%2F%2Fevil.com"); // stays one encoded segment on this site
  });

  const hostile = [
    "//evil.com", "/\\evil.com", "/%09/evil.com", "/\t/evil.com", "/\r\n/evil.com", "/\u0000/evil.com", "https://evil.com", "javascript:alert(1)",
    "/..//evil.com", "/.//evil.com", "/a/..//evil.com", "/a/../..//evil.com", "/%2e%2e//evil.com", "/%2E//evil.com", "/./\\evil.com",
    "/login", "/login?next=/cart", "/signup?next=/cart", "/%6cogin", "/%6cogin?x=1", "/a/../login", "", undefined, null, "/" + "a".repeat(2001),
  ];

  it("refuses anything that could leave the site, loop back to sign-in, or is not a path", () => {
    for (const next of hostile) expect(safeNextPath(next), JSON.stringify(next)).toBeNull();
  });

  it("whatever it returns is a single-slash path on this origin", () => {
    for (const next of [...hostile, "/%2F%2Fevil.com", "/a/./b/../c", "/cart ", "/x?u=//evil.com#//evil.com"]) {
      const out = safeNextPath(next);
      if (out === null) continue;
      expect(out.startsWith("/") && !out.startsWith("//") && !out.startsWith("/\\"), out).toBe(true);
      expect(new URL(out, "http://x").origin).toBe("http://x");
      expect(safeNextPath(out)).toBe(out);
    }
  });
});

describe("loginHref", () => {
  it("sends the visitor to sign in and back to the page (with its query) afterwards", () => {
    expect(loginHref("/cart")).toBe("/login?next=%2Fcart");
    expect(loginHref("/artworks?style=Abstract&page=2")).toBe("/login?next=%2Fartworks%3Fstyle%3DAbstract%26page%3D2");
  });
});

describe("formatPrice", () => {
  it("keeps whole-dollar prices without cents", () => expect(formatPrice(1000, "USD")).toBe("$1,000"));
  it("shows cents when the price has them, so the display matches the charge", () => {
    expect(formatPrice(16.99, "USD")).toBe("$16.99");
    expect(formatPrice(21.3, "USD")).toBe("$21.30");
    expect(formatPrice(1092.25, "USD")).toBe("$1,092.25");
  });
});
