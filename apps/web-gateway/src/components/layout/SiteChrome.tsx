"use client";

import { usePathname } from "next/navigation";
import { SiteBanner } from "@/components/layout/SiteBanner";

/** Storefront header/footer everywhere except /admin, which ships its own shell. */
export function SiteChrome({ header, footer, children }: { header: React.ReactNode; footer: React.ReactNode; children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return <>{children}</>;
  return (
    <div className="flex min-h-screen flex-col">
      <SiteBanner />
      {header}
      <main className="flex-1">{children}</main>
      {footer}
    </div>
  );
}
