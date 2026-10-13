import {
  Frame,
  GalleryVerticalEnd,
  LayoutDashboard,
  MessageSquareWarning,
  Package,
  SlidersHorizontal,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavBadge = "pendingArtists" | "pendingArtworks" | "openComplaints";
export type NavChild = { label: string; href: string };
export type NavItem = { label: string; href: string; icon: LucideIcon; badge?: NavBadge; children?: NavChild[] };

export const ADMIN_NAV_GROUPS: { title?: string; items: NavItem[] }[] = [
  { items: [{ label: "Overview", href: "/admin", icon: LayoutDashboard }] },
  {
    title: "Needs review",
    items: [
      { label: "Artists", href: "/admin/artists/pending", icon: UserCheck, badge: "pendingArtists" },
      { label: "Artworks", href: "/admin/artworks/pending", icon: Frame, badge: "pendingArtworks" },
      { label: "Complaints", href: "/admin/complaints", icon: MessageSquareWarning, badge: "openComplaints" },
    ],
  },
  {
    title: "People",
    items: [
      {
        label: "Users",
        href: "/admin/users",
        icon: Users,
        children: [
          { label: "Customers", href: "/admin/users?role=customer" },
          { label: "Artists", href: "/admin/users?role=artist" },
        ],
      },
    ],
  },
  {
    title: "Catalog",
    items: [
      { label: "All artworks", href: "/admin/artworks", icon: Frame },
      { label: "Exhibitions", href: "/exhibitions/manage", icon: GalleryVerticalEnd },
    ],
  },
  { title: "Sales", items: [{ label: "Orders", href: "/admin/orders", icon: Package }] },
  { title: "System", items: [{ label: "Config", href: "/admin/config", icon: SlidersHorizontal }] },
];

/**
 * Which nav row is current. The users list is one page for two rows (Customers / Artists), told apart by `?role=`;
 * a user's detail page lights the Users row itself. Elsewhere the longest matching href wins, so
 * /admin/artists/pending does not also light up a shorter prefix.
 */
export function activeNavHref(pathname: string, role: string | null): string | undefined {
  if (pathname === "/admin/users") return role === "artist" ? "/admin/users?role=artist" : "/admin/users?role=customer";
  const hrefs = ADMIN_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
  const matches = hrefs.filter((h) => pathname === h || (h !== "/admin" && pathname.startsWith(`${h}/`)));
  return matches.sort((a, b) => b.length - a.length)[0];
}
