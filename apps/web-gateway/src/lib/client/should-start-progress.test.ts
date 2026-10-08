import { expect, it } from "vitest";
import { hasNestedInteractive, shouldStartProgress } from "./should-start-progress";

const click = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
};
const link = { href: "https://atelier.test/gallery", target: "", hasDownload: false };
const here = "https://atelier.test/home?tab=a";

it("starts for a plain left click on an internal link to a different path", () => {
  expect(shouldStartProgress(click, link, here)).toBe(true);
  expect(shouldStartProgress(click, { ...link, target: "_self" }, here)).toBe(true);
});

it("ignores a right or middle click", () => {
  expect(shouldStartProgress({ ...click, button: 1 }, link, here)).toBe(false);
  expect(shouldStartProgress({ ...click, button: 2 }, link, here)).toBe(false);
});

it("ignores meta, ctrl, shift and alt clicks", () => {
  for (const key of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) {
    expect(shouldStartProgress({ ...click, [key]: true }, link, here)).toBe(false);
  }
});

it("ignores defaultPrevented", () => {
  expect(shouldStartProgress({ ...click, defaultPrevented: true }, link, here)).toBe(false);
});

it("ignores target=_blank", () => {
  expect(shouldStartProgress(click, { ...link, target: "_blank" }, here)).toBe(false);
});

it("ignores download links", () => {
  expect(shouldStartProgress(click, { ...link, hasDownload: true }, here)).toBe(false);
});

it("ignores external origins", () => {
  expect(shouldStartProgress(click, { ...link, href: "https://other.test/gallery" }, here)).toBe(false);
});

it("ignores hash-only changes", () => {
  expect(shouldStartProgress(click, { ...link, href: "https://atelier.test/home?tab=a#x" }, here)).toBe(false);
});

it("ignores a link to the current path and query", () => {
  expect(shouldStartProgress(click, { ...link, href: here }, here)).toBe(false);
});

it("starts when only the query changes", () => {
  expect(shouldStartProgress(click, { ...link, href: "https://atelier.test/home?tab=b" }, here)).toBe(true);
});

it("ignores a null anchor", () => {
  expect(shouldStartProgress(click, null, here)).toBe(false);
});

// Plain-object DOM stand-ins: `closest` answers for the interactive selector, `contains` for the anchor.
const interactiveEl = {};
const anchorEl = (inside: object[]) => ({ contains: (n: object) => inside.includes(n) });
const targetWith = (hit: object | null) => ({ closest: () => hit });

it("a click on a button nested inside the link does not count as navigation", () => {
  expect(hasNestedInteractive(targetWith(interactiveEl), anchorEl([interactiveEl]))).toBe(true);
});

it("a click on the link text itself still counts", () => {
  expect(hasNestedInteractive(targetWith(null), anchorEl([]))).toBe(false);
});

it("a button that wraps the link (ancestor of the anchor) does not block navigation", () => {
  expect(hasNestedInteractive(targetWith(interactiveEl), anchorEl([]))).toBe(false);
});

it("an input or label inside the link does not count", () => {
  const selectors: string[] = [];
  const target = { closest: (sel: string) => (selectors.push(sel), interactiveEl) };
  expect(hasNestedInteractive(target, anchorEl([interactiveEl]))).toBe(true);
  for (const tag of ["input", "label", "select", "textarea", "summary", "button", "[role=button]"]) {
    expect(selectors[0]).toContain(tag);
  }
});

it("an anchor that is itself interactive (role=button) does not count as a nested control", () => {
  const anchor = { contains: (n: unknown) => n === anchor };
  expect(hasNestedInteractive({ closest: () => anchor }, anchor)).toBe(false);
});
