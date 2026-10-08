import { expect, it } from "vitest";
import { shouldResetScroll } from "./scroll-policy";

it("never on the first mount (browser scroll restoration on reload wins)", () => {
  expect(shouldResetScroll({ prev: null, next: "/", traversal: false })).toBe(false);
});

it("never when the pathname did not change", () => {
  expect(shouldResetScroll({ prev: "/artworks", next: "/artworks", traversal: false })).toBe(false);
});

it("never on back/forward (the browser restores scroll)", () => {
  expect(shouldResetScroll({ prev: "/", next: "/artworks", traversal: true })).toBe(false);
});

it("never into a non-stage route", () => {
  expect(shouldResetScroll({ prev: "/artworks", next: "/artworks/abc", traversal: false })).toBe(false);
});

it("push into a stage route, from a stage or a non-stage route", () => {
  expect(shouldResetScroll({ prev: "/", next: "/artworks", traversal: false })).toBe(true);
  expect(shouldResetScroll({ prev: "/artworks/abc", next: "/artworks", traversal: false })).toBe(true);
});
