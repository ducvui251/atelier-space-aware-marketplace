"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Ban, PackageOpen, UserX } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { DateRangeFilter, DateRangeNote, localDay, useDateRange } from "@/components/ui/date-range-filter";
import { joinedOn, parseDbTime, userStatusVariant } from "@/components/admin/user-rows";
import { useApiResource } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import { cn, formatPrice, latestUnpaidOnly } from "@/lib/utils";
import { isAiLabelled } from "@atelier/contracts";
import type { Artwork, Complaint, Order } from "@/types";

type DetailOrder = Order & { paymentStatus?: string | null };

type Detail = {
  user: { id: string; authUserId: string; fullName: string; email: string; role: "buyer" | "artist" | "admin"; createdAt: string; suspendedAt?: string; suspensionReason?: string };
  actions: { action: "suspend" | "reactivate"; reason: string | null; actorName: string; createdAt: string }[];
  /** Messages the account filed from its lock screen (artists only), newest first. */
  reports?: { id: string; message: string; createdAt: string }[];
  artist?: { id: string; displayName: string; verificationStatus: string; location?: string; nationality?: string; bio?: string; verificationNote?: string; resubmissionMessage?: string; resubmittedAt?: string; suspended?: boolean } | null;
  artworks?: { items: Artwork[]; total: number } | null;
  orders?: { items: DetailOrder[]; total: number } | null;
  earnings?: { received?: number; pendingPayment?: number; refunded?: number } | null;
  stats?: { orderCount: number; totalSpent: number } | null;
  complaints?: Complaint[] | null;
  unavailable: string[];
};

type TabKey = "overview" | "orders" | "complaints" | "activity" | "artworks" | "reports";

const when = (value: string) => parseDbTime(value).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-caption font-medium text-muted-foreground">{label}</p>
      <div className="mt-0.5 text-body-sm text-foreground">{children}</div>
    </div>
  );
}

function Unavailable({ name, list }: { name: string; list: string[] }) {
  return list.includes(name) ? <p className="mt-3 text-body-sm text-muted-foreground">This section couldn&apos;t be loaded right now.</p> : null;
}

/** Suspend (reason required) / Reactivate / Approve-Reject for a pending artist. Two-step, like the existing reject flow. */
function Actions({ detail, onChanged }: { detail: Detail; onChanged: () => void }) {
  const { user, artist } = detail;
  const [mode, setMode] = React.useState<"idle" | "suspend" | "reactivate" | "reject">("idle");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function run(path: string, body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const result = await apiFetch<{ warning?: string } | null>(path, { method: "POST", body: JSON.stringify(body) });
      setMode("idle");
      setReason("");
      if (result?.warning) setError(result.warning); // the lock worked, only hiding/restoring the artworks failed
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (user.role === "admin") return null;
  const suspended = Boolean(user.suspendedAt);
  const pendingArtist = artist?.verificationStatus === "pending" && !suspended;

  return (
    <div className="flex flex-col items-end gap-2">
      {mode === "suspend" || mode === "reject" ? (
        <div className="flex min-w-[280px] flex-wrap items-center justify-end gap-2">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder={mode === "suspend" ? "Reason for locking" : "Rejection reason"} className="h-9 min-w-[220px] flex-1" />
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !reason.trim()}
            onClick={() => (mode === "suspend" ? run(`/api/admin/users/${user.id}/suspend`, { reason: reason.trim() }) : run(`/api/admin/artists/${artist!.id}/review`, { status: "rejected", note: reason.trim() }))}
          >
            {mode === "suspend" ? "Confirm lock" : "Confirm reject"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMode("idle")}>
            Cancel
          </Button>
        </div>
      ) : mode === "reactivate" ? (
        <div className="flex items-center gap-2">
          <span className="text-body-sm text-muted-foreground">Let {user.fullName} use the site again?</span>
          <Button size="sm" disabled={busy} onClick={() => run(`/api/admin/users/${user.id}/reactivate`, {})}>
            Confirm unlock
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMode("idle")}>
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          {pendingArtist ? (
            <>
              <Button size="sm" disabled={busy} onClick={() => run(`/api/admin/artists/${artist!.id}/review`, { status: "verified" })}>
                Approve
              </Button>
              <Button size="sm" variant="outline" onClick={() => setMode("reject")}>
                Reject
              </Button>
            </>
          ) : null}
          {suspended ? (
            <Button size="sm" variant="outline" onClick={() => setMode("reactivate")}>
              Unlock profile
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setMode("suspend")}>
              Lock profile
            </Button>
          )}
        </div>
      )}
      {error ? <p className="text-caption text-destructive-foreground">{error}</p> : null}
    </div>
  );
}

function OrderLine({ order }: { order: DetailOrder }) {
  const { data: artwork } = useApiResource<Artwork>(`/api/artworks/${encodeURIComponent(order.artworkId)}`);
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-4">
      <div className="min-w-[200px] flex-1">
        <p className="truncate text-body-sm font-medium text-foreground">{artwork?.title ?? order.artworkId}</p>
        <p className="mt-0.5 text-caption text-muted-foreground">
          Order {order.id.slice(0, 8)} · {parseDbTime(order.createdAt).toLocaleDateString("en-US")}
        </p>
      </div>
      <span className="text-body-sm font-medium text-foreground">{formatPrice(order.totalAmount, order.currency)}</span>
      <Badge variant={order.status === "cancelled" ? "destructive" : order.status === "completed" ? "success" : order.status === "pending" || order.status === "confirmed" ? "warning" : "outline"} className="capitalize">
        {order.status}
      </Badge>
    </div>
  );
}

function OrdersTab({ detail }: { detail: Detail }) {
  const range = useDateRange();
  const { from, to } = range;
  const all = latestUnpaidOnly((detail.orders?.items ?? []).map((o) => ({ ...o, paymentStatus: o.paymentStatus ?? null }))).filter((o) => {
    const day = localDay(parseDbTime(o.createdAt));
    return (!from || day >= from) && (!to || day <= to);
  });
  return (
    <div>
      {/* One bar as wide as the list below, so the filter lines up with the rows instead of floating over the corner. */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3">
        <p className="pb-2.5 text-body-sm text-muted-foreground">{all.length} order{all.length === 1 ? "" : "s"}</p>
        <DateRangeFilter {...range} />
      </div>
      <DateRangeNote from={from} to={to} count={all.length} />
      <Unavailable name="orders" list={detail.unavailable} />
      <div className="mt-5 flex flex-col gap-3">
        {all.length === 0 ? <EmptyState icon={PackageOpen} title={from || to ? "No orders in this date range" : "No orders"} description={from || to ? "Try a wider date range, or clear the dates." : "Nothing has been ordered here yet."} /> : all.map((o) => <OrderLine key={o.id} order={o} />)}
      </div>
    </div>
  );
}

function Overview({ detail }: { detail: Detail }) {
  const { user, artist, stats, earnings, artworks } = detail;
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="rounded-lg border border-border bg-muted/30 p-4">
        <p className="eyebrow">Account</p>
        <div className="mt-3 flex flex-col gap-3">
          <Field label="Name">{user.fullName}</Field>
          <Field label="Email">{user.email}</Field>
          <Field label="Role">{user.role === "buyer" ? "Customer" : "Artist"}</Field>
          <Field label="Joined">{joinedOn(user.createdAt)}</Field>
          <Field label="Account ID">
            <span className="font-mono text-caption">{user.id}</span>
          </Field>
        </div>
      </div>
      <div className="rounded-lg border border-border bg-muted/30 p-4">
        <p className="eyebrow">{user.role === "artist" ? "Artist profile" : "Purchases"}</p>
        <div className="mt-3 flex flex-col gap-3">
          {user.role === "artist" ? (
            <>
              <Field label="Display name">{artist?.displayName ?? "—"}</Field>
              <Field label="Location">{artist ? `${artist.location || "—"}${artist.nationality ? ` · ${artist.nationality}` : ""}` : "—"}</Field>
              <Field label="Verification">{artist ? <Badge variant={userStatusVariant(artist.verificationStatus)} className="capitalize">{artist.verificationStatus}</Badge> : "—"}</Field>
              {artist?.resubmissionMessage ? (
                <Field label="Resubmitted">
                  <span className="whitespace-pre-wrap break-words">{artist.resubmissionMessage}</span>
                  {artist.resubmittedAt ? <span className="block text-caption text-muted-foreground">{when(artist.resubmittedAt)}</span> : null}
                </Field>
              ) : null}
              {artist?.verificationStatus === "rejected" && artist.verificationNote ? <Field label="Rejected because">{artist.verificationNote}</Field> : null}
              {artist?.resubmissionMessage && artist.verificationNote ? <Field label="Earlier reason">{artist.verificationNote}</Field> : null}
              <Field label="Artworks">{artworks ? artworks.total : "—"}</Field>
              <Field label="Earnings (90 days)">
                {earnings ? `${formatPrice(earnings.received ?? 0, "USD")} received · ${formatPrice(earnings.pendingPayment ?? 0, "USD")} pending · ${formatPrice(earnings.refunded ?? 0, "USD")} refunded` : "—"}
              </Field>
            </>
          ) : (
            <>
              <Field label="Orders">{stats ? stats.orderCount : "—"}</Field>
              <Field label="Total spent">{stats ? formatPrice(stats.totalSpent, "USD") : "—"}</Field>
            </>
          )}
        </div>
        <Unavailable name={user.role === "artist" ? "artist" : "stats"} list={detail.unavailable} />
      </div>
    </div>
  );
}

function UserDetailView() {
  const { id } = useParams<{ id: string }>();
  const { data, loading, error, refresh } = useApiResource<Detail>(`/api/admin/users/${encodeURIComponent(id)}`);
  const [tab, setTab] = React.useState<TabKey>("overview");

  const back = (
    <Link href={`/admin/users?role=${data?.user.role === "artist" ? "artist" : "customer"}`} className="focus-ring inline-flex items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft className="size-4" />
      Back to users
    </Link>
  );

  if (loading) return <div>{back}<Skeleton className="mt-6 h-24 w-full rounded-lg" /><Skeleton className="mt-4 h-64 w-full rounded-lg" /></div>;
  if (error || !data) {
    return (
      <div>
        {back}
        <div className="mt-8">
          <EmptyState icon={error?.includes("not found") ? UserX : AlertTriangle} title={error?.includes("not found") ? "Account not found" : "Couldn't load this account"} description={error ?? "Try again."} action={<Button variant="outline" onClick={refresh}>Retry</Button>} />
        </div>
      </div>
    );
  }

  const { user, artist } = data;
  const suspended = Boolean(user.suspendedAt);
  const reports = data.reports ?? [];
  const sinceSuspension = suspended ? reports.filter((r) => parseDbTime(r.createdAt) >= parseDbTime(user.suspendedAt!)).length : 0;
  const status = suspended ? "suspended" : user.role === "artist" ? artist?.verificationStatus ?? "active" : "active";
  const tabs: { key: TabKey; label: string }[] = [
    { key: "overview", label: "Overview" },
    { key: "orders", label: `Orders${data.orders ? ` ${data.orders.total}` : ""}` },
    { key: "complaints", label: `Complaints${data.complaints ? ` ${data.complaints.length}` : ""}` },
    { key: "activity", label: `Activity ${data.actions.length}` },
    ...(user.role === "artist" ? [{ key: "artworks" as const, label: `Artworks${data.artworks ? ` ${data.artworks.total}` : ""}` }, { key: "reports" as const, label: `Reports ${reports.length}` }] : []),
  ];

  return (
    <div>
      {back}
      <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <AdminPageTitle
            badge={
              <Badge variant={userStatusVariant(status)} className="capitalize">
                {status}
              </Badge>
            }
          >
            {user.fullName}
          </AdminPageTitle>
          <p className="text-body-sm text-muted-foreground">
            {user.email} · {user.role === "artist" ? "Artist" : user.role === "admin" ? "Admin" : "Customer"} · Joined {joinedOn(user.createdAt)}
          </p>
        </div>
        <Actions detail={data} onChanged={refresh} />
      </div>

      {suspended ? (
        <div className="mt-6 flex items-start gap-3 rounded-lg border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">
          <Ban className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Suspended on {when(user.suspendedAt!)}
            {user.suspensionReason ? ` — ${user.suspensionReason}` : ""}. This account can&apos;t use the site until it is reactivated.
            {artist?.suspended ? " The artist's artworks are hidden from the public listings." : ""}
            {sinceSuspension > 0 ? (
              <>
                {" "}
                <button type="button" className="focus-ring font-medium underline" onClick={() => setTab("reports")}>
                  The artist has filed {sinceSuspension} report{sinceSuspension === 1 ? "" : "s"}.
                </button>
              </>
            ) : null}
          </p>
        </div>
      ) : null}

      <div role="tablist" className="mt-6 flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn("focus-ring rounded-full border px-5 py-2.5 text-body transition-colors", tab === t.key ? "border-foreground bg-foreground text-inverse" : "border-border bg-surface text-foreground hover:bg-muted")}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === "overview" ? <Overview detail={data} /> : null}
        {tab === "orders" ? <OrdersTab detail={data} /> : null}
        {tab === "complaints" ? (
          <div className="flex flex-col gap-3">
            <Unavailable name="complaints" list={data.unavailable} />
            {(data.complaints ?? []).length === 0 ? (
              <EmptyState icon={PackageOpen} title="No complaints" description="This account hasn't filed any complaint." />
            ) : (
              data.complaints!.map((c) => (
                <div key={c.id} className="rounded-lg border border-border bg-surface p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-body-sm text-foreground">{c.reason}</p>
                    <Badge variant={c.status === "open" ? "warning" : c.status === "resolved" ? "success" : "neutral"} className="capitalize">
                      {c.status}
                    </Badge>
                  </div>
                  {c.resolutionNote ? <p className="mt-2 text-caption text-muted-foreground">Resolution: {c.resolutionNote}</p> : null}
                </div>
              ))
            )}
          </div>
        ) : null}
        {tab === "activity" ? (
          data.actions.length === 0 ? (
            <EmptyState icon={PackageOpen} title="No admin activity" description="No one has suspended or reactivated this account." />
          ) : (
            <ol className="flex flex-col gap-3">
              {data.actions.map((a, i) => (
                <li key={i} className="rounded-lg border border-border bg-surface p-4 text-body-sm">
                  <span className="font-medium text-foreground">{a.action === "suspend" ? "Suspended" : "Reactivated"}</span> by {a.actorName} · {when(a.createdAt)}
                  {a.reason ? <p className="mt-1 text-muted-foreground">Reason: {a.reason}</p> : null}
                </li>
              ))}
            </ol>
          )
        ) : null}
        {tab === "reports" ? (
          reports.length === 0 ? (
            <EmptyState icon={PackageOpen} title="No reports" description="This artist hasn't written to the team from the suspension screen." />
          ) : (
            <ol className="flex flex-col gap-3">
              {reports.map((r) => (
                <li key={r.id} className="rounded-lg border border-border bg-surface p-4 text-body-sm">
                  <p className="text-caption text-muted-foreground">{when(r.createdAt)}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-foreground">{r.message}</p>
                </li>
              ))}
            </ol>
          )
        ) : null}
        {tab === "artworks" ? (
          <div className="flex flex-col gap-3">
            <Unavailable name="artworks" list={data.unavailable} />
            {(data.artworks?.items ?? []).length === 0 ? (
              <EmptyState icon={PackageOpen} title="No artworks" description="This artist hasn't listed any artwork." />
            ) : (
              data.artworks!.items.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-4">
                  <p className="min-w-[200px] flex-1 truncate text-body-sm font-medium text-foreground">{a.title}</p>
                  <span className="text-body-sm text-foreground">{isAiLabelled(a) ? "AI · view only" : formatPrice(a.price, a.currency)}</span>
                  <Badge variant="outline" className="capitalize">{a.availability}</Badge>
                  <Badge variant={userStatusVariant(a.verificationStatus)} className="capitalize">{a.verificationStatus}</Badge>
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function AdminUserDetailPage() {
  return (
    <PageContainer className="py-10">
      <RequireRole role="admin">
        <UserDetailView />
      </RequireRole>
    </PageContainer>
  );
}
