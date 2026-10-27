"use client";

import Link from "next/link";
import type { ComponentType } from "react";
import {
  AlertTriangle,
  ShieldQuestion,
  Users,
  Package,
  DollarSign,
  Clock,
  CheckCircle2,
  XCircle,
  CreditCard,
  Truck,
  AlertCircle,
  CircleDot,
} from "lucide-react";
import type { AdminStats } from "@atelier/contracts";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { TrendChart } from "@/components/charts/TrendChart";
import { AnimatedValue } from "@/components/charts/AnimatedValue";
import { cn, formatPrice } from "@/lib/utils";
import { useApiResource } from "@/lib/client/hooks";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

type Tone = "success" | "warning" | "destructive" | "neutral";

const TONE_ICON_CLASS: Record<Tone, string> = {
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
  neutral: "text-muted-foreground",
};

/**
 * Every status a breakdown box renders here — validated against the
 * dataviz skill's palette checker, this design system's success/warning/
 * destructive tokens fall BELOW the colorblind-safe separation floor (some
 * pairs aren't reliably distinguishable even with normal color vision). So
 * color here is decorative reinforcement only; the icon shape is what
 * actually carries the identity, per row, always paired with the text label.
 */
const STATUS_STYLE: Record<string, { icon: ComponentType<{ className?: string }>; tone: Tone }> = {
  pending: { icon: Clock, tone: "warning" },
  confirmed: { icon: CircleDot, tone: "warning" },
  paid: { icon: CreditCard, tone: "success" },
  shipped: { icon: Truck, tone: "success" },
  completed: { icon: CheckCircle2, tone: "success" },
  verified: { icon: CheckCircle2, tone: "success" },
  resolved: { icon: CheckCircle2, tone: "success" },
  cancelled: { icon: XCircle, tone: "destructive" },
  rejected: { icon: XCircle, tone: "destructive" },
  failed: { icon: AlertCircle, tone: "destructive" },
  open: { icon: AlertCircle, tone: "warning" },
};
const DEFAULT_STATUS_STYLE = { icon: CircleDot, tone: "neutral" as Tone };

function StatusBreakdown({
  title,
  counts,
  linkBase,
  linkableStatuses,
  index = 0,
}: {
  index?: number;
  title: string;
  counts: Record<string, number>;
  linkBase?: string;
  /** Restricts which rows link out — admin.order_feed's "failed" bucket, for example, has no matching commerce.orders status to filter /admin/orders by. */
  linkableStatuses?: readonly string[];
}) {
  // Work to do first: pending/open lead, the rest keep their order. No proportion bars: the large settled
  // counts (e.g. 4,643 verified) would hide the few items that need attention.
  const entries = Object.entries(counts).sort(([a], [b]) => Number(b === "pending" || b === "open") - Number(a === "pending" || a === "open"));

  return (
    <div style={{ "--i": index } as React.CSSProperties} className="rise-in rounded-lg border border-border bg-surface p-5">
      <p className="text-caption text-muted-foreground">{title}</p>
      <dl className="mt-3 flex flex-col gap-2.5">
        {entries.map(([status, count]) => {
          const { icon: Icon, tone } = STATUS_STYLE[status] ?? DEFAULT_STATUS_STYLE;
          const row = (
            <div className="flex items-center justify-between text-body-sm">
              <dt className="flex items-center gap-1.5 capitalize text-foreground">
                <Icon className={cn("size-3.5 shrink-0", TONE_ICON_CLASS[tone])} />
                {status}
              </dt>
              <dd className={cn("tabular-nums text-foreground", (status === "pending" || status === "open") && count > 0 ? "font-semibold" : "font-medium")}>{count}</dd>
            </div>
          );
          const canLink = linkBase && (!linkableStatuses || linkableStatuses.includes(status));
          return canLink ? (
            <Link
              key={status}
              href={`${linkBase}?status=${encodeURIComponent(status)}`}
              className="focus-ring -mx-2 rounded px-2 py-0.5 transition-colors hover:bg-muted"
            >
              {row}
            </Link>
          ) : (
            <div key={status} className="px-0 py-0.5">
              {row}
            </div>
          );
        })}
      </dl>
    </div>
  );
}

const TONE_BADGE_BG: Record<Tone, string> = {
  success: "bg-success-soft",
  warning: "bg-warning-soft",
  destructive: "bg-destructive-soft",
  neutral: "bg-accent-soft",
};
const TONE_BADGE_ICON: Record<Tone, string> = {
  success: "text-success-foreground",
  warning: "text-warning-foreground",
  destructive: "text-destructive-foreground",
  neutral: "text-accent-foreground",
};

function StatCard({
  icon: Icon,
  label,
  value,
  note,
  href,
  tone = "neutral",
  index = 0,
}: {
  index?: number;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: React.ReactNode;
  /** Small context line under the figure. */
  note?: string;
  href?: string;
  /** "Is this number fine or does it need attention?" — reserved status color on the icon chip, never the only signal (icon shape + label carry the meaning; see StatusBreakdown for why). */
  tone?: Tone;
}) {
  const content = (
    <div className="h-full rounded-lg border border-border bg-surface p-5">
      <div className="flex items-center gap-2 text-muted-foreground">
        <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", TONE_BADGE_BG[tone])}>
          <Icon className={cn("size-3.5", TONE_BADGE_ICON[tone])} />
        </span>
        <span className="text-caption">{label}</span>
      </div>
      <p className="mt-3 font-display text-h2 tabular-nums text-foreground">{value}</p>
      {note ? <p className="mt-1 text-caption text-muted-foreground">{note}</p> : null}
    </div>
  );
  return href ? (
    <Link href={href} style={{ "--i": index } as React.CSSProperties} className="rise-in focus-ring block h-full rounded-lg transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-0.5 active:scale-[0.99]">
      {content}
    </Link>
  ) : (
    <div style={{ "--i": index } as React.CSSProperties} className="rise-in h-full">{content}</div>
  );
}

function AdminOverview() {
  const { data, loading, error, refresh } = useApiResource<AdminStats>("/api/admin/stats");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-h2 text-foreground">Admin overview</h1>
        <Link href="/admin/users" className="focus-ring inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-body-sm text-foreground transition-colors hover:bg-muted">
          <Users className="size-4" aria-hidden />
          Manage users
        </Link>
      </div>

      {error ? (
        <div className="mt-6 flex items-center justify-between gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">
          <span>Couldn&apos;t load stats: {error}</span>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : null}

      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading ? (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[104px] w-full rounded-lg" />)
        ) : (
          <>
            <StatCard
              icon={ShieldQuestion}
              label="Artists pending review"
              index={0}
              value={<AnimatedValue value={data?.pendingArtists ?? 0} format={String} />}
              href="/admin/artists/pending"
              tone={(data?.pendingArtists ?? 0) > 0 ? "warning" : "success"}
            />
            <StatCard
              icon={Package}
              label="Artworks pending review"
              index={1}
              value={<AnimatedValue value={data?.pendingArtworks ?? 0} format={String} />}
              href="/admin/artworks/pending"
              tone={(data?.pendingArtworks ?? 0) > 0 ? "warning" : "success"}
            />
            <StatCard
              icon={AlertTriangle}
              label="Open complaints"
              index={2}
              value={<AnimatedValue value={data?.openComplaints ?? 0} format={String} />}
              href="/admin/complaints"
              tone={(data?.openComplaints ?? 0) > 0 ? "destructive" : "success"}
            />
            <StatCard
              icon={DollarSign}
              label="Revenue (paid)"
              index={3}
              value={<AnimatedValue value={data?.revenue ?? 0} format={(n) => formatPrice(n, "USD")} />}
              note={(data?.awaitingPayment ?? 0) > 0 ? `Awaiting payment ${formatPrice(data?.awaitingPayment ?? 0, "USD")}` : undefined}
              href="/admin/orders"
            />
          </>
        )}
      </div>

      {loading ? (
        <div className="mt-8">
          <Skeleton className="h-40 w-full rounded-lg" />
        </div>
      ) : data?.revenueTrend ? (
        <div className="mt-8 rounded-lg border border-border bg-surface p-5">
          <TrendChart label="Revenue (paid)" period="day" series={data.revenueTrend.series} currency={data.revenueTrend.currency} from={data.revenueTrend.from} to={data.revenueTrend.to} />
        </div>
      ) : null}

      {!loading && data ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatusBreakdown index={4} title="Orders" counts={data.orderStatusCounts} linkBase="/admin/orders" linkableStatuses={["pending", "paid", "completed"]} />
          <StatusBreakdown index={5} title="Artist verification" counts={data.verificationStatusCounts.artists} linkBase="/admin/artists" />
          <StatusBreakdown index={6} title="Artwork verification" counts={data.verificationStatusCounts.artworks} linkBase="/admin/artworks" />
          <StatusBreakdown index={7} title="Complaints" counts={data.complaintStatusCounts} linkBase="/admin/complaints" />
        </div>
      ) : null}
    </>
  );
}

export default function AdminPage() {
  return (
    <PageContainer className="py-10">
      <RequireRole role="admin">
        <AdminOverview />
      </RequireRole>
    </PageContainer>
  );
}
