import { beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/cart" }));
vi.mock("@/lib/client/hooks", () => ({ useAuth: () => ({ ready: true, currentUser: null }) }));

import { RequireRole } from "./RequireRole";

beforeEach(() => { vi.stubGlobal("React", React); });

it("signed out: Sign in comes back to the page that asked for it", () => {
  const html = renderToStaticMarkup(<RequireRole role="buyer"><p>cart</p></RequireRole>);
  expect(html).toContain('href="/login?next=%2Fcart"');
  expect(html).not.toContain("<p>cart</p>");
});

it("signed out: the page's query comes back too", () => {
  vi.stubGlobal("window", { location: { search: "?checkout=success" } });
  try {
    const html = renderToStaticMarkup(<RequireRole role="buyer"><p>orders</p></RequireRole>);
    expect(html).toContain('href="/login?next=%2Fcart%3Fcheckout%3Dsuccess"');
  } finally {
    vi.unstubAllGlobals();
  }
});
