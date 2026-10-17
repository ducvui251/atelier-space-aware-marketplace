import { expect, it } from "vitest";
import { canViewExhibition, exhibitionTransitionError } from "./exhibition-lifecycle";

it("keeps the artist stage private while published exhibitions are visible to everyone", () => {
  for (const audience of ["public", "artist", "admin"] as const) {
    expect(canViewExhibition({ type: "public", status: "artists" }, audience)).toBe(audience !== "public");
    expect(canViewExhibition({ type: "public", status: "published" }, audience)).toBe(true);
    expect(canViewExhibition({ type: "public", status: "draft" }, audience)).toBe(audience === "admin");
    expect(canViewExhibition({ type: "public", status: "archived" }, audience)).toBe(audience === "admin");
  }
});
it("allows either publication audience and switching audiences while preserving draft restrictions", () => {
  expect(exhibitionTransitionError({ type: "public", status: "draft" }, "published")).toBeNull();
  expect(exhibitionTransitionError({ type: "public", status: "draft" }, "artists")).toBeNull();
  expect(exhibitionTransitionError({ type: "public", status: "artists" }, "published")).toBeNull();
  expect(exhibitionTransitionError({ type: "public", status: "published" }, "artists")).toBeNull();
  expect(exhibitionTransitionError({ type: "public", status: "artists" }, "draft")).not.toBeNull();
  expect(exhibitionTransitionError({ type: "individual", status: "draft" }, "published")).toBeNull();
  expect(exhibitionTransitionError({ type: "individual", status: "draft" }, "artists")).not.toBeNull();
});
