"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock } from "lucide-react";
import type { UserRole } from "@/types";
import { useAuth } from "@/lib/client/hooks";
import { loginHref } from "@/lib/utils";
import { PageContainer } from "@/components/layout/PageContainer";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";

interface RequireRoleProps {
  role: UserRole | UserRole[];
  children: React.ReactNode;
  loadingFallback?: React.ReactNode;
}

export function RequireRole({ role, children, loadingFallback }: RequireRoleProps) {
  const { currentUser, ready } = useAuth();
  const pathname = usePathname();
  const roles = Array.isArray(role) ? role : [role];

  if (!ready) return <>{loadingFallback ?? null}</>;

  if (!currentUser) {
    return (
      <PageContainer className="py-16">
        <EmptyState
          icon={Lock}
          title="Sign in required"
          description="Sign in to continue to this area."
          action={
            <Button asChild>
              <Link href={loginHref(pathname + (typeof window === "undefined" ? "" : window.location.search))}>Sign in</Link>
            </Button>
          }
        />
      </PageContainer>
    );
  }

  if (!roles.includes(currentUser.role)) {
    return (
      <PageContainer className="py-16">
        <EmptyState
          icon={Lock}
          title="Access denied"
          description={`This area is for ${roles.join(" or ")} accounts only.`}
          action={
            <Button asChild variant="outline">
              <Link href="/">Back to home</Link>
            </Button>
          }
        />
      </PageContainer>
    );
  }

  return <>{children}</>;
}
