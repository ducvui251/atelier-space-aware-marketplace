export type AccountMenuLink = { href: string; label: string; icon: "account" | "orders" | "exhibitions" | "artist" | "admin" };
type Role = "buyer" | "artist" | "admin";

/**
 * The links in the storefront's account menu, by role. An admin gets no Orders (that page is for buying) and no Manage
 * exhibitions (the admin dashboard has its own Exhibitions area), just the account and the way back to the dashboard.
 */
export function accountMenuLinks(role: Role): AccountMenuLink[] {
  const links: AccountMenuLink[] = [{ href: "/account", label: "Account", icon: "account" }];
  if (role !== "admin") links.push({ href: "/orders", label: "Orders", icon: "orders" });
  if (role === "artist") links.push({ href: "/exhibitions/manage", label: "Manage exhibitions", icon: "exhibitions" }, { href: "/artist", label: "Artist dashboard", icon: "artist" });
  if (role === "admin") links.push({ href: "/admin", label: "Admin", icon: "admin" });
  return links;
}
