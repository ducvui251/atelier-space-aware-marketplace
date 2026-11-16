"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowLeft, ChevronDown, PackageOpen, WifiOff, X } from "lucide-react";
import type { ArtistArtworkViews, ArtistAudience, ArtistEarnings } from "@atelier/contracts";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { RequireVerifiedArtist } from "@/components/auth/RequireVerifiedArtist";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { FilterSelect } from "@/components/ui/filter-select";
import { usePortalContainer } from "@/components/ui/portal-container";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { TrendChart } from "@/components/charts/TrendChart";
import { AnimatedValue } from "@/components/charts/AnimatedValue";
import { cn, formatPrice, latestUnpaidOnly } from "@/lib/utils";
import { viewsDialogDescription } from "@/lib/analytics-views";
import { STAGES, stageOf } from "@/lib/order-stage";
import { useApiResource } from "@/lib/client/hooks";
import type { Artwork, Order, Shipment } from "@/types";

interface Section<T> {
  data: T | null;
  unavailable: boolean;
}

interface ArtworkPerformanceRow {
  artworkId: string;
  title: string;
  imageUrl: string;
  availability: string;
  verificationStatus: string;
  saves: number;
  views: number | null;
  salesCount: number;
  revenue: number;
  lastSoldAt: string | null;
}

const RECENTLY_SOLD_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function isRecentlySold(lastSoldAt: string | null): boolean {
  if (!lastSoldAt) return false;
  return Date.now() - new Date(lastSoldAt).getTime() <= RECENTLY_SOLD_WINDOW_MS;
}

interface ArtistAnalyticsResponse {
  artistId: string;
  period: "day" | "week" | "month";
  from: string;
  to: string;
  correlationId: string;
  earnings: Section<ArtistEarnings>;
  audience: Section<ArtistAudience>;
  views: Section<ArtistArtworkViews>;
  artworkPerformance: Section<ArtworkPerformanceRow[]> & { total: number };
  conversion: { data: { eligibleOrders: number; views: number; rate: number | null } | null; unavailable: boolean; reason: string | null };
}

function UnavailableCard({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-dashed border-border-strong bg-surface p-5 text-caption text-muted-foreground">
      <WifiOff className="size-4 shrink-0" />
      {label} is unavailable right now.
    </div>
  );
}

// Percent change vs the previous equal-length range; null when there is no
// baseline to compare against (previous value missing or zero).
function pctChange(current: number | null | undefined, previous: number | null | undefined): number | null {
  if (current == null || previous == null || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

function Delta({ pct }: { pct: number | null }) {
  if (pct === null) return <p className="mt-1 text-caption text-muted-foreground">No previous data</p>;
  const up = pct >= 0;
  return (
    <p className={`mt-1 text-caption ${up ? "text-success-foreground" : "text-destructive-foreground"}`}>
      {up ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}% vs previous period
    </p>
  );
}

function KpiCard({ label, value, onClick, delta, note }: { label: string; value: ReactNode; onClick?: () => void; delta?: number | null; note?: string }) {
  const content = (
    <div className="h-full rounded-lg border border-border bg-surface p-5">
      <p className="text-caption text-muted-foreground">{label}</p>
      <p className="mt-2 font-display text-h3 tabular-nums text-foreground">{value}</p>
      {delta !== undefined ? <Delta pct={delta} /> : null}
      {note ? <p className="mt-1 text-caption text-muted-foreground">{note}</p> : null}
    </div>
  );
  // Clicking opens the order list for this bucket right here as a popup
  // (PaymentOrdersDialog below) instead of navigating away, with the same
  // hover lift as a hint that it's clickable.
  return onClick ? (
    <button type="button" onClick={onClick} className="focus-ring block h-full w-full rounded-lg text-left transition-transform hover:-translate-y-0.5">
      {content}
    </button>
  ) : (
    content
  );
}

type PaymentFilter = "received" | "pendingPayment" | "refunded";

const PAYMENT_FILTER_TITLE: Record<PaymentFilter, string> = {
  received: "Received orders",
  pendingPayment: "Pending payment orders",
  refunded: "Refunded orders",
};

type ArtistOrder = Order & { shipment: Shipment | null; paymentStatus: string | null };

function PaymentOrderRow({ order }: { order: ArtistOrder }) {
  const { data: artwork } = useApiResource<Artwork>(`/api/artworks/${encodeURIComponent(order.artworkId)}`);
  return (
    <div className="flex items-center gap-3 rounded-md border border-border p-3">
      <div className="relative size-12 shrink-0 overflow-hidden rounded-md bg-muted">
        <ArtworkImage src={artwork?.imageUrl ?? ""} alt={artwork?.title ?? ""} fill sizes="48px" className="object-cover" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-body-sm font-medium text-foreground">{artwork?.title ?? order.artworkId}</p>
        <p className="text-caption text-muted-foreground">
          {formatPrice(order.totalAmount, order.currency)} · {new Date(order.createdAt).toLocaleDateString("en-US")}
        </p>
      </div>
      <Badge variant={STAGES[stageOf(order)].variant} className="shrink-0">
        {STAGES[stageOf(order)].label}
      </Badge>
    </div>
  );
}

function PopupShell({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string; children: ReactNode }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal container={usePortalContainer()}>
        <DialogPrimitive.Overlay className="modal-overlay fixed inset-0 z-50 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[min(94vw,560px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface p-6 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0">
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
          <DialogPrimitive.Title className="pr-8 text-h3 font-medium text-foreground">{title}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="mt-0.5 text-caption text-muted-foreground">{description}</DialogPrimitive.Description>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function ViewLog({ artworkId, from, to }: { artworkId: string; from: string; to: string }) {
  const { data, loading, error } = useApiResource<{ items: { viewedAt: string }[]; total: number }>(
    `/api/artist/analytics/views/${encodeURIComponent(artworkId)}?from=${from}&to=${to}`,
  );
  if (loading) return <Skeleton className="mt-3 h-16 w-full rounded-md" />;
  if (error || !data) return <p role="alert" className="mt-3 text-body-sm text-destructive">{error ?? "View log is unavailable."}</p>;
  return (
    <ul className="mt-3 flex max-h-56 flex-col gap-1.5 overflow-y-auto">
      {data.items.map((v) => (
        <li key={v.viewedAt} className="rounded-md border border-border px-3 py-2 text-body-sm text-foreground">
          {new Date(v.viewedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
        </li>
      ))}
      {data.total > data.items.length ? <li className="px-1 text-caption text-muted-foreground">Showing the latest {data.items.length} of {data.total} views.</li> : null}
    </ul>
  );
}

/** Views drill-down: which artworks were viewed (most first); click one to expand when, right under it. */
function ViewsDialog({ rows, viewedTotal, from, to, open, onOpenChange }: { rows: ArtworkPerformanceRow[]; viewedTotal: number; from: string; to: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const viewed = rows.filter((r) => (r.views ?? 0) > 0).sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
  return (
    <PopupShell
      open={open}
      onOpenChange={(o) => {
        if (!o) setPickedId(null);
        onOpenChange(o);
      }}
      title="Viewed artworks"
      description={viewsDialogDescription(viewed.length, viewedTotal)}
    >
      <div className="mt-5 flex flex-col gap-2">
        {viewed.length === 0 ? (
          <EmptyState icon={PackageOpen} title="No views yet" description="Nothing was viewed in this date range." />
        ) : (
          viewed.map((row) => {
            const expanded = pickedId === row.artworkId;
            return (
              <div key={row.artworkId} className="rounded-md border border-border">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setPickedId(expanded ? null : row.artworkId)}
                  className="focus-ring flex w-full items-center gap-3 rounded-md p-3 text-left transition-colors hover:bg-muted"
                >
                  <div className="relative size-12 shrink-0 overflow-hidden rounded-md bg-muted">
                    <ArtworkImage src={row.imageUrl} alt={row.title} fill sizes="48px" className="object-cover" />
                  </div>
                  <p className="min-w-0 flex-1 truncate text-body-sm font-medium text-foreground">{row.title}</p>
                  <Badge variant="outline" className="shrink-0">
                    {row.views} {row.views === 1 ? "view" : "views"}
                  </Badge>
                  <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
                </button>
                {expanded ? (
                  <div className="border-t border-border px-3 pb-3">
                    <ViewLog artworkId={row.artworkId} from={from} to={to} />
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </PopupShell>
  );
}

interface FollowerOrder {
  id: string;
  artworkId: string;
  totalAmount: number;
  currency: string;
  status: string;
  createdAt: string;
}

interface FollowerRow {
  buyerId: string;
  name: string;
  followedAt: string;
  isCustomer: boolean;
  orders: FollowerOrder[];
}

function FollowerOrderLine({ order }: { order: FollowerOrder }) {
  const { data: artwork } = useApiResource<Artwork>(`/api/artworks/${encodeURIComponent(order.artworkId)}`);
  return (
    <div className="flex items-center gap-3">
      <div className="relative size-10 shrink-0 overflow-hidden rounded-md bg-muted">
        <ArtworkImage src={artwork?.imageUrl ?? ""} alt={artwork?.title ?? ""} fill sizes="40px" className="object-cover" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-body-sm text-foreground">{artwork?.title ?? "Artwork"}</p>
        <p className="text-caption text-muted-foreground">
          {formatPrice(order.totalAmount, order.currency)} · {new Date(order.createdAt).toLocaleDateString("en-US", { dateStyle: "medium" })}
        </p>
      </div>
      <Badge variant={STAGES[stageOf({ status: order.status as never, paymentStatus: "success" })].variant} className="shrink-0">
        {STAGES[stageOf({ status: order.status as never, paymentStatus: "success" })].label}
      </Badge>
    </div>
  );
}

/** Followers drill-down: who, since when, and which of them have already bought. */
function FollowersDialog({ from, to, open, onOpenChange }: { from: string; to: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const { data, loading, error } = useApiResource<{ total: number; newInRange: number; items: FollowerRow[] }>(
    open ? `/api/artist/followers?from=${from}&to=${to}` : null,
  );
  return (
    <PopupShell
      open={open}
      onOpenChange={(o) => {
        if (!o) setPickedId(null);
        onOpenChange(o);
      }}
      title="Followers"
      description={data ? `${data.total} follower${data.total === 1 ? "" : "s"} · ${data.newInRange} new in this date range · select one for details` : "Loading…"}
    >
      <div className="mt-5 flex max-h-96 flex-col gap-2 overflow-y-auto">
        {loading ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full rounded-md" />)
        ) : error || !data ? (
          <p role="alert" className="text-body-sm text-destructive">{error ?? "Followers are unavailable."}</p>
        ) : data.items.length === 0 ? (
          <EmptyState icon={PackageOpen} title="No followers yet" description="People who follow you will show up here." />
        ) : (
          data.items.map((f) => {
            const expanded = pickedId === f.buyerId;
            const spent = f.orders.reduce((sum, o) => sum + o.totalAmount, 0);
            return (
              <div key={f.buyerId} className="rounded-md border border-border">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setPickedId(expanded ? null : f.buyerId)}
                  className="focus-ring flex w-full items-center gap-3 rounded-md p-3 text-left transition-colors hover:bg-muted"
                >
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-body-sm font-medium text-foreground" aria-hidden>
                    {f.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-sm font-medium text-foreground">{f.name}</p>
                    <p className="text-caption text-muted-foreground">Followed {new Date(f.followedAt).toLocaleDateString("en-US", { dateStyle: "medium" })}</p>
                  </div>
                  {f.isCustomer ? <Badge variant="success" className="shrink-0">Customer</Badge> : null}
                  <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
                </button>
                {expanded ? (
                  <div className="flex flex-col gap-3 border-t border-border p-3">
                    {f.orders.length === 0 ? (
                      <p className="text-body-sm text-muted-foreground">No purchases from you yet.</p>
                    ) : (
                      <>
                        <p className="text-caption text-muted-foreground">
                          {f.orders.length} purchase{f.orders.length === 1 ? "" : "s"} · {formatPrice(spent, f.orders[0].currency)} total
                        </p>
                        {f.orders.map((o) => (
                          <FollowerOrderLine key={o.id} order={o} />
                        ))}
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </PopupShell>
  );
}

/**
 * Popup version of the Received/Pending payment/Refunded drill-down — the
 * artist asked for an in-place list rather than navigating to a separate
 * page (contrast with the admin dashboard's StatCard, which does link
 * out). Reuses the same /api/artist/orders?paymentFilter= endpoint built
 * for that page, just rendered inline here.
 */
function PaymentOrdersDialog({ filter, onOpenChange }: { filter: PaymentFilter | null; onOpenChange: (open: boolean) => void }) {
  const { data, loading, error } = useApiResource<{ items: ArtistOrder[]; total: number }>(
    filter ? `/api/artist/orders?paymentFilter=${filter}` : null,
  );
  const orders = latestUnpaidOnly(data?.items ?? []);

  return (
    <PopupShell
      open={filter !== null}
      onOpenChange={onOpenChange}
      title={filter ? PAYMENT_FILTER_TITLE[filter] : ""}
      description={data ? `${orders.length} order${orders.length === 1 ? "" : "s"}` : "Loading…"}
    >
          <div className="mt-5 flex flex-col gap-2">
            {loading ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-[68px] w-full rounded-md" />)
            ) : error ? (
              <p role="alert" className="text-body-sm text-destructive">
                {error}
              </p>
            ) : orders.length === 0 ? (
              <EmptyState icon={PackageOpen} title="No orders here" description="Nothing in this bucket yet." />
            ) : (
              orders.map((order) => <PaymentOrderRow key={order.id} order={order} />)
            )}
          </div>
    </PopupShell>
  );
}

const ARTWORK_PAGE_SIZE = 10;
/** Below this many views a conversion rate is noise, so none is shown. */
const MIN_VIEWS_FOR_CONVERSION = 20;

function orderCountsNote(counts: ArtistEarnings["orderCounts"]): string {
  return `${counts.processing} processing, ${counts.shipped} shipped, ${counts.completed} completed, ${counts.cancelled} cancelled`;
}

type ConversionData = { eligibleOrders: number; views: number; rate: number | null } | null;

function conversionLabel(data: ConversionData): string {
  return data && data.rate !== null && data.views >= MIN_VIEWS_FOR_CONVERSION ? `${(data.rate * 100).toFixed(1)}%` : "—";
}

function conversionNote(data: ConversionData): string {
  if (!data || data.rate === null || data.views < MIN_VIEWS_FOR_CONVERSION) return "Not enough views yet";
  return `${data.eligibleOrders} orders from ${data.views} views`;
}

const RANGE_OPTIONS = [7, 30, 90] as const;
type RangeDays = (typeof RANGE_OPTIONS)[number];

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function rangeQuery(days: number, endOffsetDays = 0) {
  const to = addDays(new Date().toISOString().slice(0, 10), -endOffsetDays);
  return { from: addDays(to, -(days - 1)), to };
}

function ArtistAnalyticsView() {
  // Defaults to "day" rather than "month": grouping 90 days of activity
  // into whole months can collapse everything into a single wide bar,
  // which reads as broken/static — daily buckets show the real shape of
  // the trend immediately, and the artist can still widen it from here.
  const [period, setPeriod] = useState<"day" | "week" | "month">("day");
  const [artworkPage, setArtworkPage] = useState(1);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [followersOpen, setFollowersOpen] = useState(false);
  const [paymentPopup, setPaymentPopup] = useState<PaymentFilter | null>(null);
  const [rangeDays, setRangeDays] = useState<RangeDays>(90);
  const current = rangeQuery(rangeDays);
  const previous = rangeQuery(rangeDays, rangeDays);
  const { data, loading, error, refresh } = useApiResource<ArtistAnalyticsResponse>(
    `/api/artist/analytics?period=${period}&from=${current.from}&to=${current.to}`,
  );
  // Preceding equal-length window, only used for the KPI deltas. Requested only
  // once the current range and grouping have loaded (stale data from the old grouping must not count): each call fans out to several services
  // under a 3s timeout, so firing both at once makes both time out.
  const { data: prevData } = useApiResource<ArtistAnalyticsResponse>(
    data?.from === current.from && data.period === period ? `/api/artist/analytics?period=${period}&from=${previous.from}&to=${previous.to}` : null,
  );
  // useApiResource keeps the old response while a new one loads; only compare against data for the window being compared.
  const prev = prevData?.from === previous.from && prevData.to === previous.to ? prevData : null;

  return (
    <>
      <Link href="/artist" className="focus-ring inline-flex items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" />
        Back to dashboard
      </Link>

      <AdminPageTitle>Analytics</AdminPageTitle>
      <p className="eyebrow mt-6">Artist dashboard</p>
      <div className="mt-2 flex flex-wrap items-start justify-end gap-4">
        <div className="flex flex-wrap gap-4">
        <FilterSelect
          label="Date range"
          value={String(rangeDays)}
          options={RANGE_OPTIONS.map((d) => ({ value: String(d), label: `Last ${d} days` }))}
          onChange={(v) => setRangeDays(Number(v) as RangeDays)}
        />
        <FilterSelect
          label="Revenue grouping"
          value={period}
          options={[
            { value: "day", label: "By day" },
            { value: "week", label: "By week" },
            { value: "month", label: "By month" },
          ]}
          onChange={setPeriod}
        />
        </div>
      </div>

      {error ? (
        <div className="mt-6 flex items-center justify-between gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">
          <span>Couldn&apos;t load analytics: {error}</span>
          <button type="button" onClick={refresh} className="focus-ring underline underline-offset-2">
            Retry
          </button>
        </div>
      ) : null}

      {loading && !data ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[88px] w-full rounded-lg" />
          ))}
        </div>
      ) : data ? (
        // While a new range or grouping loads, the previous figures stay on screen (dimmed) so the chart can move
        // from the old bars to the new ones instead of the whole page blanking out.
        <div aria-busy={loading} className={cn("transition-opacity duration-150 ease-out", loading && "opacity-60")}>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <KpiCard
              label="Views"
              value={data.views.data ? <AnimatedValue value={data.views.data.totalViews} format={String} /> : "—"}
              delta={pctChange(data.views.data?.totalViews, prev?.views.data?.totalViews)}
              onClick={data.artworkPerformance.data ? () => setViewsOpen(true) : undefined}
            />
            {data.audience.unavailable || !data.audience.data ? (
              <UnavailableCard label="Followers" />
            ) : (
              <KpiCard
                label="Followers"
                value={<AnimatedValue value={data.audience.data.totalFollowers} format={String} />}
                note={`${data.audience.data.growth >= 0 ? "+" : ""}${data.audience.data.growth} in the last ${rangeDays} days`}
                onClick={() => setFollowersOpen(true)}
              />
            )}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {data.earnings.unavailable || !data.earnings.data ? (
              <UnavailableCard label="Earnings" />
            ) : (
              <>
                <KpiCard
                  label="Received"
                  value={<AnimatedValue value={data.earnings.data.received} format={(n) => formatPrice(n, data.earnings.data!.currency)} />}
                  delta={pctChange(data.earnings.data.received, prev?.earnings.data?.received)}
                  note={orderCountsNote(data.earnings.data.orderCounts)}
                  onClick={() => setPaymentPopup("received")}
                />
                <KpiCard
                  label="Conversion"
                  value={conversionLabel(data.conversion.data)}
                  note={conversionNote(data.conversion.data)}
                />
                <KpiCard
                  label="Refunded"
                  value={<AnimatedValue value={data.earnings.data.refunded} format={(n) => formatPrice(n, data.earnings.data!.currency)} />}
                  onClick={() => setPaymentPopup("refunded")}
                />
              </>
            )}
          </div>

          <div className="mt-6 rounded-lg border border-border bg-surface p-5">
            <p className="mb-4 text-caption text-muted-foreground">Revenue trend</p>
            {data.earnings.unavailable || !data.earnings.data ? (
              <UnavailableCard label="Revenue trend" />
            ) : (
              <TrendChart
                label="Revenue received"
                period={period}
                series={data.earnings.data.trend.map((t) => ({ period: t.period, amount: t.net }))}
                currency={data.earnings.data.currency}
                from={data.earnings.data.from}
                to={data.earnings.data.to}
              />
            )}
          </div>

          <div className="mt-8">
            <p className="mb-3 text-caption text-muted-foreground">
              Artwork performance{data.artworkPerformance.data ? ` (${data.artworkPerformance.data.length} of ${data.artworkPerformance.total} artworks have activity)` : ""}
            </p>
            {data.artworkPerformance.unavailable || !data.artworkPerformance.data ? (
              <UnavailableCard label="Artwork performance" />
            ) : data.artworkPerformance.data.length === 0 ? (
              <p className="text-body-sm text-muted-foreground">{data.artworkPerformance.total === 0 ? "No listings yet." : `None of your ${data.artworkPerformance.total} artworks has views, saves or sales in this range yet.`}</p>
            ) : (
              <>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-body-sm">
                    <thead className="bg-muted text-caption text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 text-left">Artwork</th>
                        <th className="px-4 py-3 text-left">Status</th>
                        <th className="px-4 py-3 text-left">Views</th>
                        <th className="px-4 py-3 text-left">Saves</th>
                        <th className="px-4 py-3 text-left">Sales</th>
                        <th className="px-4 py-3 text-left">Revenue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.artworkPerformance.data
                        .slice((artworkPage - 1) * ARTWORK_PAGE_SIZE, artworkPage * ARTWORK_PAGE_SIZE)
                        .map((row) => (
                        <tr key={row.artworkId} className="border-t border-border">
                          <td className="flex items-center gap-3 px-4 py-3 text-foreground">
                            <div className="relative size-10 shrink-0 overflow-hidden rounded-md bg-muted">
                              <ArtworkImage src={row.imageUrl} alt={row.title} fill sizes="40px" className="object-cover" />
                            </div>
                            {row.title}
                            {isRecentlySold(row.lastSoldAt) ? <Badge variant="success">Recently sold</Badge> : null}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={row.verificationStatus === "verified" ? "success" : row.verificationStatus === "rejected" ? "destructive" : "warning"}>
                              {row.verificationStatus}
                            </Badge>
                          </td>
                          <td className="px-4 py-3" aria-label={row.views === null ? "Views unavailable" : `${row.views} views`}>
                            {row.views ?? "—"}
                          </td>
                          <td className="px-4 py-3">{row.saves}</td>
                          <td className="px-4 py-3">{row.salesCount}</td>
                          <td className="px-4 py-3">{formatPrice(row.revenue, "USD")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4">
                  <Pagination
                    currentPage={artworkPage}
                    totalPages={Math.max(1, Math.ceil(data.artworkPerformance.data.length / ARTWORK_PAGE_SIZE))}
                    onPageChange={setArtworkPage}
                    label="Artwork performance pages"
                  />
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      <FollowersDialog from={current.from} to={current.to} open={followersOpen} onOpenChange={setFollowersOpen} />
      <ViewsDialog rows={data?.artworkPerformance.data ?? []} viewedTotal={data?.views.data?.viewedArtworks ?? 0} from={current.from} to={current.to} open={viewsOpen} onOpenChange={setViewsOpen} />
      <PaymentOrdersDialog filter={paymentPopup} onOpenChange={(open) => !open && setPaymentPopup(null)} />
    </>
  );
}

export default function ArtistAnalyticsPage() {
  return (
    <PageContainer className="py-16">
      <RequireRole role="artist">
        <RequireVerifiedArtist>
          <ArtistAnalyticsView />
        </RequireVerifiedArtist>
      </RequireRole>
    </PageContainer>
  );
}

