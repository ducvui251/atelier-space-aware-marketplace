import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: { currentUser: null as null | { role: string; fullName: string; email: string }, ready: true, logout: () => undefined },
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/artist/account" }));
vi.mock("@/lib/client/hooks", () => ({ useAuth: () => mocks.auth }));
vi.mock("@/components/layout/AdminNotificationsMenu", () => ({ AdminNotificationsMenu: () => <button aria-label="Notifications" /> }));

import { ArtistShell } from "./ArtistShell";

beforeEach(() => {
  vi.stubGlobal("React", React);
  mocks.auth.ready = true;
  mocks.auth.currentUser = { role: "artist", fullName: "Ana Artist", email: "ana@atelier.test" };
});

const html = (theme?: "dark" | "light") => renderToStaticMarkup(<ArtistShell initialTheme={theme}><p>page body</p></ArtistShell>);

describe("ArtistShell theme and header", () => {
  it("is on the work theme with the switch on by default, beside the wordmark in the sidebar (not in the header)", () => {
    const out = html();
    expect(out).toContain('data-stage="work"');
    expect(out).toMatch(/role="switch"[^>]*aria-checked="true"[^>]*aria-label="Dark theme"/);
    expect(out).toMatch(/<aside[\s\S]*?ATELIER[\s\S]*?role="switch"/);
    expect(out).not.toMatch(/<header[\s\S]*role="switch"/);
    expect(out).toMatch(/role="tooltip"[^>]*>Switch to light</);
  });

  it("light drops the work theme but keeps the sidebar, the page and the switch, now off", () => {
    const out = html("light");
    expect(out).not.toContain("data-stage");
    expect(out).not.toContain("--glass-");
    expect(out).toMatch(/role="switch"[^>]*aria-checked="false"/);
    expect(out).toMatch(/role="tooltip"[^>]*>Switch to dark</);
    expect(out.match(/<aside/g)).toHaveLength(1);
    expect(out).toContain("page body");
  });

  it("has a header the same height as the sidebar's brand block, with a slot the pages' titles go into", () => {
    const out = html();
    expect(out).toMatch(/<header[^>]*\bh-16\b/);
    expect(out).toMatch(/<div class="mb-4 flex h-16 /);
  });

  it("a signed-out visitor or a buyer gets no sidebar and no switch", () => {
    for (const user of [null, { role: "buyer", fullName: "B", email: "b@x.test" }]) {
      mocks.auth.currentUser = user;
      const out = html();
      expect(out).not.toContain("<aside");
      expect(out).not.toContain('role="switch"');
      expect(out).toContain("page body");
    }
  });
});
