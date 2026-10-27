import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ currentUser: null as { id: string } | null }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/artworks", useRouter: () => ({ push }) }));
vi.mock("@/lib/client/hooks", () => ({ useAuth: () => auth }));

import { SaveButton, saveClickAction } from "./SaveButton";

beforeEach(() => {
  vi.stubGlobal("React", React);
  auth.currentUser = null;
});

const html = (props: Partial<React.ComponentProps<typeof SaveButton>> = {}) =>
  renderToStaticMarkup(<SaveButton saved={false} onToggle={() => undefined} {...props} />);

it("a click toggles for a signed-in visitor and prompts a signed-out one", () => {
  expect(saveClickAction(true)).toBe("toggle");
  expect(saveClickAction(false)).toBe("prompt");
});

it("signed out with the prompt open: the bubble says to sign in with a Sign in button (never a nested link)", () => {
  const out = html({ hintOpen: true });
  expect(out).toMatch(/<div[^>]*role="status"[^>]*>[\s\S]*Sign in to save artworks/);
  expect(out).toMatch(/<button type="button"[^>]*>Sign in<\/button>/);
  expect(out).not.toContain("<a ");
});

it("the status region is always there (so screen readers announce it) but empty until someone clicks", () => {
  const out = html();
  expect(out).toMatch(/<div[^>]*role="status"[^>]*><\/div>/);
  expect(out).not.toContain("Sign in to save artworks");
});

it("a signed-in visitor never sees the bubble", () => {
  auth.currentUser = { id: "u1" };
  expect(html({ hintOpen: true })).not.toContain("Sign in to save artworks");
});

it("the heart keeps its accessible name", () => {
  expect(html()).toContain('aria-label="Save artwork"');
  expect(html({ saved: true })).toContain('aria-label="Remove saved artwork"');
});
