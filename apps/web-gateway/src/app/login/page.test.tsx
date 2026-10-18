import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/components/auth/LoginForm", () => ({ LoginForm: () => null }));

import LoginPage from "./page";

beforeEach(() => vi.stubGlobal("React", React));

const signupHref = async (next?: string) => {
  const html = renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve({ next }) }));
  return html.match(/<a[^>]*href="(\/signup[^"]*)"/)?.[1];
};

it("Create an account keeps a valid next, URL-encoded", async () => {
  expect(await signupHref("/artists/a1?x=1")).toBe(`/signup?next=${encodeURIComponent("/artists/a1?x=1")}`.replace(/&/g, "&amp;"));
});

it("Create an account drops a missing or unsafe next", async () => {
  expect(await signupHref()).toBe("/signup");
  expect(await signupHref("//evil.example")).toBe("/signup");
  expect(await signupHref("https://evil.example")).toBe("/signup");
});
