import { describe, expect, it } from "vitest";
import { ADMIN_NAV_GROUPS, activeNavHref } from "./admin-nav";

describe("admin sidebar", () => {
  it("has a Users dropdown with Customers and Artists, and no separate All artists", () => {
    const items = ADMIN_NAV_GROUPS.flatMap((g) => g.items);
    const users = items.find((i) => i.label === "Users");
    expect(users?.children?.map((c) => [c.label, c.href])).toEqual([
      ["Customers", "/admin/users?role=customer"],
      ["Artists", "/admin/users?role=artist"],
    ]);
    expect(items.some((i) => i.label === "All artists")).toBe(false);
  });
});

describe("activeNavHref", () => {
  it("lights the Customers or Artists child on the users list", () => {
    expect(activeNavHref("/admin/users", "artist")).toBe("/admin/users?role=artist");
    expect(activeNavHref("/admin/users", "customer")).toBe("/admin/users?role=customer");
    expect(activeNavHref("/admin/users", null)).toBe("/admin/users?role=customer"); // the list defaults to customers
  });

  it("lights the Users row itself on a user's detail page", () => {
    expect(activeNavHref("/admin/users/574f27d5", null)).toBe("/admin/users");
  });

  it("keeps the longest-match rule for the other pages", () => {
    expect(activeNavHref("/admin", null)).toBe("/admin");
    expect(activeNavHref("/admin/orders", null)).toBe("/admin/orders");
    expect(activeNavHref("/admin/artists/pending", null)).toBe("/admin/artists/pending");
    expect(activeNavHref("/admin/artworks/pending", null)).toBe("/admin/artworks/pending");
  });
});

describe("Exhibitions in the admin area", () => {
  it("the sidebar opens the in-shell exhibitions page and highlights it, instead of leaving for the storefront manager", () => {
    const item = ADMIN_NAV_GROUPS.flatMap((g) => g.items).find((i) => i.label === "Exhibitions");
    expect(item?.href).toBe("/admin/exhibitions");
    expect(activeNavHref("/admin/exhibitions", null)).toBe("/admin/exhibitions");
  });
});
