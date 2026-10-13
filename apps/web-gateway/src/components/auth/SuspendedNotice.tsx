"use client";

import { Ban } from "lucide-react";
import { useAuth } from "@/lib/client/hooks";
import { Button } from "@/components/ui/button";

/** Covers the app for a suspended account: every API call already answers 401 for them, this says why. */
export function SuspendedNotice() {
  const { currentUser, logout } = useAuth();
  if (!currentUser?.suspension) return null;
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="suspended-title" className="fixed inset-0 z-[100] flex items-center justify-center bg-background p-6">
      <div className="w-full max-w-md text-center">
        <Ban className="mx-auto size-10 text-muted-foreground" aria-hidden />
        <h1 id="suspended-title" className="mt-5 font-display text-h2 text-foreground">Your account is suspended</h1>
        {currentUser.suspension.reason ? <p className="mt-3 text-body text-muted-foreground">Reason: {currentUser.suspension.reason}</p> : null}
        <p className="mt-3 text-body-sm text-muted-foreground">You can&apos;t browse, buy or sell while the suspension lasts. If you think this is a mistake, contact the ATELIER team.</p>
        <Button className="mt-6" variant="outline" onClick={() => void logout()}>
          Sign out
        </Button>
      </div>
    </div>
  );
}
