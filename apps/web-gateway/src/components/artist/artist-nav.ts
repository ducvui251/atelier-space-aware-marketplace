import { BarChart3, Building2, LayoutList, Package, User, type LucideIcon } from "lucide-react";

export type ArtistNavItem = { label: string; href: string; icon: LucideIcon };

/** The artist workspace sidebar. Exhibitions leads to the exhibition manager, which still wears the paper theme. */
export const ARTIST_NAV: ArtistNavItem[] = [
  { label: "Listings", href: "/artist", icon: LayoutList },
  { label: "Orders", href: "/artist/orders", icon: Package },
  { label: "Analytics", href: "/artist/analytics", icon: BarChart3 },
  { label: "Exhibitions", href: "/exhibitions/manage", icon: Building2 },
  { label: "Account", href: "/artist/account", icon: User },
];

/** The sidebar row to mark current: the longest matching prefix; listing forms belong to Listings. */
export function activeArtistHref(rawPath: string): string {
  const pathname = rawPath === "/exhibitions/invitations" ? "/exhibitions/manage" : rawPath; // invitations are part of Exhibitions
  const match =ARTIST_NAV.filter((item) => item.href !== "/artist" && (pathname === item.href || pathname.startsWith(`${item.href}/`))).sort((a, b) => b.href.length - a.href.length)[0];
  return match?.href ?? "/artist";
}
