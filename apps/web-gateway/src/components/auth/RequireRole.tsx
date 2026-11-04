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
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/** What a gated page shows while the account is being looked up: the shape of a page, not a blank screen. */
function GateSkeleton() {
  return (
    <PageSkeleton>
      <Skeleton className="h-10 w-64" />
      <Skeleton className="mt-8 h-64 w-full rounded-lg" />
    </PageSkeleton>
  );
}

interface RequireRoleProps {
  role: UserRole | UserRole[];
  children: React.ReactNode;
  loadingFallback?: React.ReactNode;
}

export function RequireRole({ role, children, loadingFallback }: RequireRoleProps) {
  const { currentUser, ready } = useAuth();
  const pathname = usePathname();
  const roles = Array.isArray(role) ? role : [role];

  if (!ready) return <>{loadingFallback ?? <GateSkeleton />}</>;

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
