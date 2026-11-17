import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: { currentUser: null as null | { role: string; fullName: string; email: string }, ready: true, logout: () => undefined },
  stats: { pendingArtists: 3, pendingArtworks: 7, openComplaints: 0 },
  pathname: "/admin/artworks/pending",
  role: null as string | null,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useSearchParams: () => ({ get: () => mocks.role }),
}));
vi.mock("@/lib/client/hooks", () => ({
  useAuth: () => mocks.auth,
  useApiResource: () => ({ data: mocks.stats, refresh: () => undefined }),
}));
vi.mock("@/components/layout/AdminNotificationsMenu", () => ({ AdminNotificationsMenu: () => <button aria-label="Notifications" /> }));

import { AdminShell } from "./AdminShell";

beforeEach(() => {
  vi.stubGlobal("React", React);
  mocks.auth.ready = true;
  mocks.auth.currentUser = { role: "admin", fullName: "Ada Admin", email: "ada@atelier.test" };
  mocks.pathname = "/admin/artworks/pending";
  mocks.role = null;
});

const html = () => renderToStaticMarkup(<AdminShell><p>page body</p></AdminShell>);

describe("AdminShell on the work theme", () => {
  it("wraps the admin in the work theme with one sidebar, one main landmark and the page", () => {
    const out = html();
    expect(out).toContain('data-stage="work"');
    expect(out.match(/<aside/g)).toHaveLength(1);
    expect(out.match(/<main/g)).toHaveLength(1);
    expect(out).toContain("page body");
  });

  it("keeps every nav group, marks the current row and shows the review counts", () => {
    const out = html();
    for (const label of ["Overview", "Artists", "Artworks", "Complaints", "Users", "Orders"]) expect(out).toContain(label);
    expect(out).toMatch(/aria-current="page"[^>]*>(?:<svg[^>]*>.*?<\/svg>)?<span class="truncate">Artworks<\/span>/);
    expect(out).toContain('aria-label="7 waiting"');
    expect(out).toContain('aria-label="3 waiting"');
    expect(out).not.toContain('aria-label="0 waiting"');
  });

  it("uses the glass materials, not the paper ones: a muted highlight, a muted avatar, a solid header with no blur", () => {
    const out = html();
    expect(out).toMatch(/pointer-events-none absolute left-3 right-3 top-0 rounded-md bg-muted/);
    expect(out).not.toContain("backdrop-blur");
    expect(out).not.toContain("bg-background/85");
    expect(out).toContain("A</span>"); // the avatar initial of "Ada Admin"
    expect(out).not.toMatch(/text-primary(?![\w-])/); // oxblood is not used as text in the shell
  });

  it("keeps the sign out and storefront links", () => {
    const out = html();
    expect(out).toContain("Sign out");
    expect(out).toContain("View storefront");
  });

  it("a buyer or a signed-out visitor gets no sidebar, the wordmark and the page's own gate, still on the theme", () => {
    for (const user of [null, { role: "buyer", fullName: "B", email: "b@x.test" }]) {
      mocks.auth.currentUser = user;
      const out = html();
      expect(out).toContain('data-stage="work"');
      expect(out).not.toContain("<aside");
      expect(out.match(/<main/g)).toHaveLength(1);
      expect(out).toContain("ATELIER");
      expect(out).toContain("page body");
    }
  });

  it("has a theme switch: on, with the work theme, by default", () => {
    const out = html();
    expect(out).toMatch(/role="switch"[^>]*aria-checked="true"[^>]*aria-label="Dark theme"/);
    expect(out).toContain('data-stage="work"');
  });

  it("puts the switch beside the wordmark in the sidebar, with a tooltip naming what a click does", () => {
    const out = html();
    expect(out).toMatch(/<aside[\s\S]*?ATELIER[\s\S]*?role="switch"/);
    expect(out).not.toMatch(/<header[\s\S]*role="switch"/);
    expect(out).toMatch(/role="tooltip"[^>]*>Switch to light</);
    const light = renderToStaticMarkup(<AdminShell initialTheme="light"><p>x</p></AdminShell>);
    expect(light).toMatch(/role="tooltip"[^>]*>Switch to dark</);
  });

  it("light drops the work theme (paper tokens) but keeps the sidebar, the page and the switch, now off", () => {
    const out = renderToStaticMarkup(<AdminShell initialTheme="light"><p>page body</p></AdminShell>);
    expect(out).not.toContain("data-stage");
    expect(out).not.toContain("--glass-");
    expect(out).toMatch(/role="switch"[^>]*aria-checked="false"/);
    expect(out.match(/<aside/g)).toHaveLength(1);
    expect(out).toContain("page body");
  });

  it("holds the sidebar footprint, on the theme, while the session resolves", () => {
    mocks.auth.ready = false;
    const out = html();
    expect(out).toContain('data-stage="work"');
    expect(out.match(/<aside/g)).toHaveLength(1);
    expect(out).not.toContain("page body");
  });
});
