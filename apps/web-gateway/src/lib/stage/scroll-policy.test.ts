import { expect, it } from "vitest";
import { shouldResetScroll } from "./scroll-policy";

it("never on the first mount (browser scroll restoration on reload wins)", () => {
  expect(shouldResetScroll({ prev: null, next: "/", traversal: false, hash: false })).toBe(false);
});

it("never when the pathname did not change", () => {
  expect(shouldResetScroll({ prev: "/artworks", next: "/artworks", traversal: false, hash: false })).toBe(false);
});

it("never on back/forward (the browser restores scroll)", () => {
  expect(shouldResetScroll({ prev: "/", next: "/artworks", traversal: true, hash: false })).toBe(false);
});

it("never into a non-stage route", () => {
  expect(shouldResetScroll({ prev: "/artworks", next: "/artworks/abc", traversal: false, hash: false })).toBe(false);
});

it("never when the destination has a hash (Next scrolls to the anchor: /#collections, /artworks#search)", () => {
  expect(shouldResetScroll({ prev: "/artworks/abc", next: "/", traversal: false, hash: true })).toBe(false);
  expect(shouldResetScroll({ prev: "/", next: "/artworks", traversal: false, hash: true })).toBe(false);
});

it("push into a stage route, from a stage or a non-stage route", () => {
  expect(shouldResetScroll({ prev: "/", next: "/artworks", traversal: false, hash: false })).toBe(true);
  expect(shouldResetScroll({ prev: "/artworks/abc", next: "/artworks", traversal: false, hash: false })).toBe(true);
});
