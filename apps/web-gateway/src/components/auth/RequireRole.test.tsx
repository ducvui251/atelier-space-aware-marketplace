import { beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/cart" }));
const auth = vi.hoisted(() => ({ ready: true, currentUser: null as null }));
vi.mock("@/lib/client/hooks", () => ({ useAuth: () => auth }));

import { RequireRole } from "./RequireRole";

beforeEach(() => { vi.stubGlobal("React", React); auth.ready = true; });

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

it("while the account is being looked up it shows a loading skeleton, not a blank page, and never the page itself", () => {
  auth.ready = false;
  const html = renderToStaticMarkup(<RequireRole role="buyer"><p>cart</p></RequireRole>);
  expect(html).toContain('role="status"');
  expect(html).toContain("animate-pulse");
  expect(html).not.toContain("<p>cart</p>");
  expect(html).not.toContain("Sign in required");
});

it("a page's own loadingFallback wins over the default skeleton", () => {
  auth.ready = false;
  const html = renderToStaticMarkup(<RequireRole role="buyer" loadingFallback={<p>custom</p>}><p>cart</p></RequireRole>);
  expect(html).toContain("<p>custom</p>");
  expect(html).not.toContain("animate-pulse");
});
