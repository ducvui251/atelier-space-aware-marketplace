"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import Link from "next/link";
import { Users } from "lucide-react";
import type { AdminStats } from "@atelier/contracts";
import { AdminFitPage, AdminScroll } from "@/components/admin/AdminFit";
import { RequireRole } from "@/components/auth/RequireRole";
import { AnimatedValue } from "@/components/charts/AnimatedValue";
import { AttentionQueue } from "@/components/admin/dashboard/AttentionQueue";
import { KpiTile } from "@/components/admin/dashboard/KpiTile";
import { PlatformHealth } from "@/components/admin/dashboard/PlatformHealth";
import { RevenueCompare } from "@/components/admin/dashboard/RevenueCompare";
import { TopSellers } from "@/components/admin/dashboard/TopSellers";
import { formatPrice } from "@/lib/utils";
import { useApiResource } from "@/lib/client/hooks";
import { averageOrderValue, cancellationRate, deltaView, percentDelta, rateDeltaPoints, windowTotals } from "@/lib/admin-dashboard";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

function Unavailable({ what }: { what: string }) {
  return <div className="rounded-lg border border-dashed border-border-strong bg-surface p-5 text-body-sm text-muted-foreground">{`Couldn't load ${what}.`}</div>;
}

/** The four headline tiles. Revenue-based tiles compare the last 30 days with the 30 before; a missing source only blanks its own tile. */
function KpiRow({ data }: { data: AdminStats }) {
  const trend = data.revenueTrend;
  const current = trend ? windowTotals(trend.series) : null;
  const previous = trend ? windowTotals(trend.previousSeries) : null;
  const money = (n: number) => formatPrice(Math.round(n), "USD");
  const aov = current ? averageOrderValue(current.amount, current.orders) : null;
  const previousAov = previous ? averageOrderValue(previous.amount, previous.orders) : null;
  const rate = data.orderOutcomes ? cancellationRate(data.orderOutcomes.current) : null;
  const previousRate = data.orderOutcomes ? cancellationRate(data.orderOutcomes.previous) : null;

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {current && previous && trend ? (
        <>
          <KpiTile
            index={0}
            label="Revenue · 30 days"
            value={<AnimatedValue value={current.amount} format={money} />}
            delta={deltaView(percentDelta(current.amount, previous.amount), { higherIsBetter: true })}
            spark={trend.series.map((p) => p.amount)}
            note={data.awaitingPayment > 0 ? `Awaiting payment ${formatPrice(data.awaitingPayment, "USD")}` : undefined}
          />
          <KpiTile
            index={1}
            label="Paid orders · 30 days"
            value={<AnimatedValue value={current.orders} format={String} />}
            delta={deltaView(percentDelta(current.orders, previous.orders), { higherIsBetter: true })}
            spark={trend.series.map((p) => p.orders)}
            href="/admin/orders?status=paid"
          />
          <KpiTile
            index={2}
            label="Average order value"
            value={aov === null ? "—" : <AnimatedValue value={aov} format={money} />}
            delta={aov === null || previousAov === null ? null : deltaView(percentDelta(aov, previousAov), { higherIsBetter: true })}
            spark={trend.series.map((p) => (p.orders > 0 ? p.amount / p.orders : 0))}
          />
        </>
      ) : (
        <div className="sm:col-span-2 xl:col-span-3"><Unavailable what="revenue figures" /></div>
      )}
      <KpiTile
        index={3}
        label="Cancellation rate · 30 days"
        value={rate === null ? "—" : `${(rate * 100).toFixed(1)}%`}
        delta={data.orderOutcomes ? deltaView(rateDeltaPoints(rate, previousRate), { higherIsBetter: false, unit: "pts" }) : null}
        spark={[]}
        note={data.orderOutcomes ? "Includes abandoned checkouts" : "Couldn't load order outcomes"}
      />
    </div>
  );
}

function AdminOverview() {
  const { data, loading, error, refresh } = useApiResource<AdminStats>("/api/admin/stats?include=analytics");

  return (
    <>
      <AdminPageTitle
        badge={
          <Link href="/admin/users" className="focus-ring inline-flex shrink-0 items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-body-sm text-foreground transition-colors hover:bg-muted">
            <Users className="size-4" aria-hidden />
            <span className="max-sm:sr-only">Manage users</span>
          </Link>
        }
      >
        Admin overview
      </AdminPageTitle>

      {error ? (
        <div className="mb-3 flex shrink-0 items-center justify-between gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">
          <span>Couldn&apos;t load stats: {error}</span>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : null}

      {loading ? (
        <AdminScroll className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[112px] w-full rounded-lg" />)}
          </div>
          <div className="grid gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Skeleton className="h-[270px] w-full rounded-lg" />
            <Skeleton className="h-[270px] w-full rounded-lg" />
          </div>
          <div className="grid gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Skeleton className="h-[190px] w-full rounded-lg" />
            <Skeleton className="h-[190px] w-full rounded-lg" />
          </div>
        </AdminScroll>
      ) : data ? (
        <AdminScroll className="flex flex-col gap-3">
          <KpiRow data={data} />
          <div className="grid gap-3 xl:min-h-[250px] xl:flex-[3_1_0] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:grid-rows-[minmax(0,1fr)]">
            {data.revenueTrend ? <RevenueCompare trend={data.revenueTrend} index={4} /> : <Unavailable what="the revenue trend" />}
            <TopSellers data={data.topSellers} index={5} />
          </div>
          <div className="grid gap-3 xl:min-h-[190px] xl:flex-[2_1_0] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:grid-rows-[minmax(0,1fr)]">
            {data.queues ? <AttentionQueue queues={data.queues} now={new Date()} index={6} /> : <Unavailable what="the work queue" />}
            {/* The queues block is missing exactly when the verification counts could not be read: don't draw zeros as if they were figures. */}
            {data.queues ? <PlatformHealth verification={data.verificationStatusCounts} complaints={data.complaintStatusCounts} index={7} /> : <Unavailable what="verification figures" />}
          </div>
        </AdminScroll>
      ) : null}
    </>
  );
}

export default function AdminPage() {
  return (
    <AdminFitPage>
      <RequireRole role="admin">
        <AdminOverview />
      </RequireRole>
    </AdminFitPage>
  );
}
