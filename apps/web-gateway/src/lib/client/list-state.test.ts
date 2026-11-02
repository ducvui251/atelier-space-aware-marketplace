import { expect, it } from "vitest";
import { addressChoicePending, listState } from "./list-state";

it("a list that is still loading and has nothing yet is loading, never empty", () => {
  expect(listState(true, 0)).toBe("loading");
  expect(listState(false, 0)).toBe("empty");
});

it("a list that already holds items stays on them while it refreshes, so they never blink into a skeleton", () => {
  expect(listState(true, 3)).toBe("items");
  expect(listState(false, 3)).toBe("items");
});

it("a buyer's address choice is pending while the list loads and for the render after it arrives, before one is selected", () => {
  expect(addressChoicePending({ buyer: true, loading: true, loaded: false, selected: null })).toBe(true);
  expect(addressChoicePending({ buyer: true, loading: false, loaded: true, selected: null })).toBe(true);
  expect(addressChoicePending({ buyer: true, loading: false, loaded: true, selected: "new" })).toBe(false);
});

it("a refresh of an already loaded and chosen address list does not blink back into a skeleton", () => {
  expect(addressChoicePending({ buyer: true, loading: true, loaded: true, selected: "a1" })).toBe(false);
});

it("no address choice is pending for someone who has no address book, or when the list failed to load", () => {
  expect(addressChoicePending({ buyer: false, loading: false, loaded: false, selected: null })).toBe(false);
  expect(addressChoicePending({ buyer: true, loading: false, loaded: false, selected: null })).toBe(false); // failed: show the plain form
});
