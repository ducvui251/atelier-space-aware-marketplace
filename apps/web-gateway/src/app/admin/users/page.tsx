"use client";

import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Search, UserX } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterSelect } from "@/components/ui/filter-select";
import { Skeleton } from "@/components/ui/skeleton";
import { DateRangeFilter, DateRangeNote, dayRangeInstants, useDateRange } from "@/components/ui/date-range-filter";
import { UserRowCard, type AdminUserRow } from "@/components/admin/user-rows";
import { UserQuickView } from "@/components/admin/user-quick-view";
import { useApiResource } from "@/lib/client/hooks";

const PAGE_SIZE = 25;

type Tab = "customer" | "artist";

const STATUS_OPTIONS: Record<Tab, string[]> = {
  customer: ["all", "active", "suspended"],
  artist: ["all", "pending", "verified", "rejected", "suspended"],
};

function UsersView({ tab, initialStatus }: { tab: Tab; initialStatus: string }) {
  const [status, setStatus] = React.useState(STATUS_OPTIONS[tab].includes(initialStatus) ? initialStatus : "all");
  const [search, setSearch] = React.useState("");
  const [q, setQ] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const range = useDateRange();
  const { from, to } = range;

  React.useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  React.useEffect(() => setPage(1), [q, status, from, to]); // any new filter starts at page 1

  const query = new URLSearchParams({ role: tab === "artist" ? "artist" : "buyer", page: String(page), limit: String(PAGE_SIZE) });
  if (status !== "all") query.set("status", status);
  if (q) query.set("q", q);
  const instants = dayRangeInstants({ from, to });
  if (instants.from) query.set("from", instants.from);
  if (instants.to) query.set("to", instants.to);

  const { data, loading, error, refresh } = useApiResource<{ items: AdminUserRow[]; total: number }>(`/api/admin/users?${query.toString()}`);
  const users = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(q || from || to || status !== "all");
  const selected = users.find((u) => u.id === selectedId) ?? null;

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <span className="sr-only">Search by name or email</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            maxLength={100}
            placeholder="Search by name or email"
            className="focus-ring h-10 w-full rounded-full border border-border bg-surface pl-10 pr-4 text-body-sm text-foreground placeholder:text-muted-foreground"
          />
        </label>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <DateRangeFilter {...range} />
          <FilterSelect
            compact
            capitalize
            ariaLabel="Filter by status"
            value={status}
            options={STATUS_OPTIONS[tab].map((s) => ({ value: s, label: s === "all" ? "All statuses" : s }))}
            onChange={setStatus}
          />
        </div>
      </div>
      {from && to ? null : (
        <p className="mt-3 text-body-sm text-muted-foreground">
          {total} {tab === "artist" ? "artist" : "customer"}
          {total === 1 ? "" : "s"}
          {filtered ? " match" : ""}
        </p>
      )}
      <DateRangeNote from={from} to={to} count={total} noun={tab === "artist" ? "artist" : "customer"} />

      <div className="mt-6">
        {loading ? (
          <div className="flex flex-col gap-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[76px] w-full rounded-lg" />
            ))}
          </div>
        ) : error ? (
          <EmptyState icon={AlertTriangle} title="Couldn't load users" description={error} action={<Button variant="outline" onClick={refresh}>Retry</Button>} />
        ) : users.length === 0 ? (
          <EmptyState
            icon={UserX}
            title={filtered ? "No users match" : tab === "artist" ? "No artists yet" : "No customers yet"}
            description={filtered ? "Try a different search, status or date range." : "Accounts will show up here as people sign up."}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {users.map((user) => (
              <UserRowCard key={user.id} user={user} onSelect={(u) => setSelectedId(u.id)} />
            ))}
          </div>
        )}
      </div>

      <UserQuickView
        user={selected}
        onClose={() => setSelectedId(null)}
        onChanged={() => {
          setSelectedId(null);
          refresh();
        }}
      />

      {!loading && !error && totalPages > 1 ? (
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="text-caption text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      ) : null}
    </>
  );
}

function AdminUsersView() {
  const searchParams = useSearchParams();
  const tab: Tab = searchParams.get("role") === "artist" ? "artist" : "customer";

  return (
    <>
      <Link href="/admin" className="focus-ring inline-flex items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" />
        Back to admin overview
      </Link>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-h2 text-foreground">{tab === "artist" ? "Artists" : "Customers"}</h1>
        {tab === "artist" ? (
          <Link href="/admin/artists/pending" className="focus-ring rounded-full border border-border bg-surface px-4 py-2 text-body-sm text-foreground transition-colors hover:bg-muted">
            Pending approval
          </Link>
        ) : null}
      </div>

      <UsersView key={tab} tab={tab} initialStatus={searchParams.get("status") ?? "all"} />
    </>
  );
}

export default function AdminUsersPage() {
  return (
    <PageContainer className="py-10">
      <RequireRole role="admin">
        <Suspense fallback={null}>
          <AdminUsersView />
        </Suspense>
      </RequireRole>
    </PageContainer>
  );
}
