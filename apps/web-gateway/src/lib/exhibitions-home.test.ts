import { describe, expect, it } from "vitest";
import { exhibitionsHomePath, managerRedirectFor } from "./exhibitions-home";

describe("exhibitionsHomePath", () => {
  it("sends an admin back to the Exhibitions page of the admin dashboard", () => {
    expect(exhibitionsHomePath("admin")).toBe("/admin/exhibitions");
  });

  it("sends an artist back to their exhibitions manager", () => {
    expect(exhibitionsHomePath("artist")).toBe("/exhibitions/manage");
  });

  it("falls back to the manager while the role is not known yet or for anyone else", () => {
    expect(exhibitionsHomePath(undefined)).toBe("/exhibitions/manage");
    expect(exhibitionsHomePath("buyer")).toBe("/exhibitions/manage");
  });
});

describe("managerRedirectFor", () => {
  it("moves an admin off the storefront exhibitions manager to the dashboard", () => {
    expect(managerRedirectFor("admin")).toBe("/admin/exhibitions");
  });

  it("leaves artists (and an unknown role while loading) where they are", () => {
    expect(managerRedirectFor("artist")).toBeNull();
    expect(managerRedirectFor("buyer")).toBeNull();
    expect(managerRedirectFor(undefined)).toBeNull();
  });
});
