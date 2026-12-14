import * as React from "react";
import Link from "next/link";
import { accountMenuLinks } from "@/lib/account-menu";
import type { AccountProfile } from "@/types";

const ROW = "focus-ring rounded-md px-3 py-3 text-left text-body text-foreground transition-colors hover:bg-muted";

/** The account part of the ☰ menu: below `sm` the header has no room for the account icon, so this is the only way in. */
export function MobileAccount({ user, onSignOut }: { user: AccountProfile | null | undefined; onSignOut: () => void }) {
  return (
    <div className="mx-4 flex flex-col border-t border-border pt-3">
      {user ? (
        <>
          <p className="px-3 pb-1 text-caption text-muted-foreground">{user.fullName} · {user.email}</p>
          {accountMenuLinks(user.role).map((link) => (
            <Link key={link.href} href={link.href} className={ROW}>{link.label}</Link>
          ))}
          <button type="button" onClick={onSignOut} className={ROW}>Sign out</button>
        </>
      ) : (
        <Link href="/login" className={ROW}>Sign in</Link>
      )}
    </div>
  );
}
