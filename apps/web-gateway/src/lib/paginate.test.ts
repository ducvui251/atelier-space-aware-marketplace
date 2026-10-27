import { describe, expect, it } from "vitest";
import { paginate } from "./paginate";

const items = Array.from({ length: 25 }, (_, i) => i + 1);

describe("paginate", () => {
  it("returns the requested page of 10 with the page count", () => {
    expect(paginate(items, 1, 10)).toEqual({ items: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], page: 1, totalPages: 3 });
    expect(paginate(items, 3, 10)).toEqual({ items: [21, 22, 23, 24, 25], page: 3, totalPages: 3 });
  });

  it("clamps a page that is out of range (the list shrank after a filter or a refresh)", () => {
    expect(paginate(items, 9, 10).page).toBe(3);
    expect(paginate(items, 0, 10).page).toBe(1);
    expect(paginate(items, -4, 10).page).toBe(1);
    expect(paginate(items, Number.NaN, 10).page).toBe(1);
  });

  it("is one empty page for an empty list, and exactly full pages do not add an empty one", () => {
    expect(paginate([], 1, 10)).toEqual({ items: [], page: 1, totalPages: 1 });
    expect(paginate(items.slice(0, 20), 2, 10).totalPages).toBe(2);
  });

  it("does not change the list it is given", () => {
    const copy = [...items];
    paginate(items, 2, 10);
    expect(items).toEqual(copy);
  });
});
