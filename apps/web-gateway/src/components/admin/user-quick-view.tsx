"use client";

import { usePortalContainer } from "@/components/ui/portal-container";
import * as React from "react";
import Link from "next/link";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/client/api";
import { formatPrice } from "@/lib/utils";
import { initials, joinedOn, userStatusVariant, type AdminUserRow } from "./user-rows";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-caption font-medium text-muted-foreground">{label}</p>
      <div className="mt-0.5 text-body-sm text-foreground">{children}</div>
    </div>
  );
}

type Heading = React.ElementType<{ className?: string; children?: React.ReactNode }>;

/** Basics plus the two actions side by side: Lock / Unlock profile and View detail. Locking asks for a reason first. */
export function UserQuickBody({ user, onChanged, Title = "h2", Description = "p" }: { user: AdminUserRow; onChanged: () => void; Title?: Heading; Description?: Heading }) {
  const [mode, setMode] = React.useState<"idle" | "lock" | "unlock">("idle");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const suspended = Boolean(user.suspendedAt);

  async function run(path: string, body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(path, { method: "POST", body: JSON.stringify(body) });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-4">
        <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-muted text-body font-medium text-muted-foreground" aria-hidden>
          {initials(user.fullName)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Title className="truncate text-h3 font-medium text-foreground">{user.fullName}</Title>
            <Badge variant={userStatusVariant(user.status)} className="capitalize">
              {user.status}
            </Badge>
          </div>
          <Description className="mt-0.5 truncate text-caption text-muted-foreground">{user.email}</Description>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-5">
        <Field label="Role">{user.role === "artist" ? "Artist" : "Customer"}</Field>
        <Field label="Joined">{joinedOn(user.createdAt)}</Field>
        {user.role === "artist" ? (
          <>
            <Field label="Verification">
              <span className="capitalize">{user.verificationStatus ?? "—"}</span>
            </Field>
            <Field label="Artworks">{user.artworkCount ?? 0}</Field>
          </>
        ) : (
          <>
            <Field label="Orders">{user.orderCount ?? 0}</Field>
            <Field label="Total spent">{formatPrice(user.totalSpent ?? 0, "USD")}</Field>
          </>
        )}
      </div>
      {suspended ? <p className="mt-4 text-body-sm text-destructive-foreground">Suspended since {joinedOn(user.suspendedAt!)}</p> : null}

      <div className="mt-6">
        {mode === "lock" ? (
          <div className="flex flex-wrap items-center gap-2">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="Reason for locking" aria-label="Reason for locking" className="h-9 min-w-[200px] flex-1" />
            <Button size="sm" variant="outline" disabled={busy || !reason.trim()} onClick={() => run(`/api/admin/users/${user.id}/suspend`, { reason: reason.trim() })}>
              Confirm lock
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode("idle")}>
              Cancel
            </Button>
          </div>
        ) : mode === "unlock" ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-body-sm text-muted-foreground">Let {user.fullName} use the site again?</span>
            <Button size="sm" disabled={busy} onClick={() => run(`/api/admin/users/${user.id}/reactivate`, {})}>
              Confirm unlock
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode("idle")}>
              Cancel
            </Button>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button variant="outline" className={suspended ? "flex-1" : "flex-1 text-destructive-foreground"} onClick={() => setMode(suspended ? "unlock" : "lock")}>
              {suspended ? "Unlock profile" : "Lock profile"}
            </Button>
            <Button asChild className="flex-1">
              <Link href={`/admin/users/${user.id}`}>View detail</Link>
            </Button>
          </div>
        )}
        {error ? <p className="mt-2 text-caption text-destructive-foreground">{error}</p> : null}
      </div>
    </>
  );
}

/** The popup the users list opens when a row is picked. `onChanged` runs after a lock/unlock succeeded (the list reloads, the popup closes). */
export function UserQuickView({ user, onClose, onChanged }: { user: AdminUserRow | null; onClose: () => void; onChanged: () => void }) {
  const portalContainer = usePortalContainer(); // dialogs open inside the themed workspace
  return (
    <DialogPrimitive.Root open={user !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal container={portalContainer}>
        <DialogPrimitive.Overlay className="modal-overlay fixed inset-0 z-50 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[min(94vw,460px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface p-6 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0">
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
          {user ? <UserQuickBody key={user.id} user={user} onChanged={onChanged} Title={DialogPrimitive.Title} Description={DialogPrimitive.Description} /> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
