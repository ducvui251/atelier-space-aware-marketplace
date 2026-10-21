import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ currentUser: null as { id: string } | null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/artworks" }));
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

it("signed out with the prompt open: the bubble says to sign in and links to /login back to this page", () => {
  const out = html({ hintOpen: true });
  expect(out).toContain('role="status"');
  expect(out).toContain("Sign in to save artworks");
  expect(out).toMatch(/<a [^>]*href="\/login\?next=%2Fartworks"[^>]*>Sign in<\/a>/);
});

it("the bubble is closed until someone clicks", () => {
  expect(html()).not.toContain("Sign in to save artworks");
});

it("a signed-in visitor never sees the bubble", () => {
  auth.currentUser = { id: "u1" };
  expect(html({ hintOpen: true })).not.toContain("Sign in to save artworks");
});

it("the heart keeps its accessible name", () => {
  expect(html()).toContain('aria-label="Save artwork"');
  expect(html({ saved: true })).toContain('aria-label="Remove saved artwork"');
});
