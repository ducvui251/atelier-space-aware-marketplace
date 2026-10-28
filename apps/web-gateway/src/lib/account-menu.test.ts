import { describe, expect, it } from "vitest";
import { accountMenuLinks } from "./account-menu";

const hrefs = (role: Parameters<typeof accountMenuLinks>[0]) => accountMenuLinks(role).map((link) => link.href);

describe("accountMenuLinks", () => {
  it("gives a customer their account and their orders", () => {
    expect(hrefs("buyer")).toEqual(["/account", "/orders"]);
  });

  it("gives an artist the account, their orders as a buyer, the exhibitions manager and the artist dashboard", () => {
    expect(hrefs("artist")).toEqual(["/account", "/orders", "/exhibitions/manage", "/artist"]);
  });

  it("gives an admin only the account and the admin dashboard: an admin runs the marketplace, they are not a buyer, and exhibitions are managed inside the dashboard", () => {
    expect(hrefs("admin")).toEqual(["/account", "/admin"]);
  });

  it("labels every link", () => {
    for (const role of ["buyer", "artist", "admin"] as const) {
      for (const link of accountMenuLinks(role)) expect(link.label.length).toBeGreaterThan(0);
    }
  });
});
