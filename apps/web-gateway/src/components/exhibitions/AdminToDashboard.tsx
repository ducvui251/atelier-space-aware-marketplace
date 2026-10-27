"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/client/hooks";
import { managerRedirectFor } from "@/lib/exhibitions-home";

/** Sends an admin who lands on the storefront exhibitions manager to the dashboard's Exhibitions page; everyone else sees the page. */
export function AdminToDashboard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { currentUser } = useAuth();
  const target = managerRedirectFor(currentUser?.role);
  React.useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);
  return target ? null : <>{children}</>;
}
