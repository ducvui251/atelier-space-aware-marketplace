import { describe, expect, it } from "vitest";
import { DEFAULT_MANAGE_FILTERS, filterManaged, pageOf, type ManagedExhibition } from "./manage-exhibitions";

const room = (id: string, extra: Partial<ManagedExhibition> = {}) =>
  ({ id, title: id, slug: id, status: "draft", creatorId: "host", updatedAt: "2026-01-01", ...extra }) as ManagedExhibition;

const items = [
  room("Autumn", { updatedAt: "2026-03-01", creatorId: "me" }),
  room("Winter", { updatedAt: "2026-05-01", status: "published", contentKind: "ai" }),
  room("Spring", { updatedAt: "2026-04-01", openToJoin: true, status: "artists" }),
];
const ids = (filters: Partial<typeof DEFAULT_MANAGE_FILTERS>) => filterManaged(items, { ...DEFAULT_MANAGE_FILTERS, ...filters }, "me").map((item) => item.id);

describe("filterManaged", () => {
  it("puts the last edited first by default", () => expect(ids({})).toEqual(["Winter", "Spring", "Autumn"]));
  it("sorts oldest first or by title", () => {
    expect(ids({ sort: "oldest" })).toEqual(["Autumn", "Spring", "Winter"]);
    expect(ids({ sort: "title" })).toEqual(["Autumn", "Spring", "Winter"]);
  });
  it("treats a room with no content kind as regular", () => {
    expect(ids({ content: "ai" })).toEqual(["Winter"]);
    expect(ids({ content: "regular" })).toEqual(["Spring", "Autumn"]);
  });
  it("combines search and status", () => {
    expect(ids({ text: " WIN ", status: "published" })).toEqual(["Winter"]);
    expect(ids({ text: "win", status: "draft" })).toEqual([]);
  });
  it("splits by the viewer's part in the room", () => {
    expect(ids({ role: "hosting" })).toEqual(["Autumn"]);
    expect(ids({ role: "joined" })).toEqual(["Winter"]);
    expect(ids({ role: "open" })).toEqual(["Spring"]);
  });
});

describe("pageOf", () => {
  const many = Array.from({ length: 25 }, (_, i) => i);
  it("cuts 12 to a page", () => expect(pageOf(many, 3)).toEqual({ items: [24], page: 3, totalPages: 3 }));
  it("falls back to the last page when the list shrinks", () => expect(pageOf(many.slice(0, 5), 3)).toMatchObject({ page: 1, totalPages: 1 }));
});
