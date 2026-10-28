"use client";

import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { LayoutDashboard, LogOut, Package, ShieldCheck, User } from "lucide-react";
import { useAuth } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { accountMenuLinks, type AccountMenuLink } from "@/lib/account-menu";

const ICONS: Record<AccountMenuLink["icon"], typeof User> = { account: User, orders: Package, exhibitions: LayoutDashboard, artist: LayoutDashboard, admin: ShieldCheck };

export function AccountMenu({ className }: { className?: string }) {
  const { currentUser, logout } = useAuth();

  if (!currentUser) {
    return (
      <Link
        href="/login"
        aria-label="Sign in"
        className={cn(
          "focus-ring flex size-10 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted",
          className,
        )}
      >
        <User className="size-5" />
      </Link>
    );
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label="Account menu"
          className={cn(
            "focus-ring flex size-10 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted",
            className,
          )}
        >
          <User className="size-5" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-56 rounded-md border border-border bg-surface p-1.5 shadow-md"
        >
          <div className="px-2.5 py-2">
            <p className="text-body-sm font-medium text-foreground">{currentUser.fullName}</p>
            <p className="text-caption text-muted-foreground">{currentUser.email}</p>
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          {accountMenuLinks(currentUser.role).map((link) => {
            const Icon = ICONS[link.icon];
            return (
              <DropdownMenu.Item key={link.href} asChild>
                <Link
                  href={link.href}
                  className="focus-ring flex items-center gap-2 rounded-sm px-2.5 py-2 text-body-sm text-foreground outline-none transition-colors hover:bg-muted"
                >
                  <Icon className="size-4" />
                  {link.label}
                </Link>
              </DropdownMenu.Item>
            );
          })}
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item
            onSelect={() => logout()}
            className="focus-ring flex items-center gap-2 rounded-sm px-2.5 py-2 text-body-sm text-destructive outline-none transition-colors hover:bg-destructive-soft"
          >
            <LogOut className="size-4" />
            Sign out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
