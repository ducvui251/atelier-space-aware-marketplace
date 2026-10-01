"use client";

import Link from "next/link";
import { useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowLeft, PackageOpen, WifiOff, X } from "lucide-react";
import type { ArtistArtworkViews, ArtistAudience, ArtistEarnings } from "@atelier/contracts";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { RequireVerifiedArtist } from "@/components/auth/RequireVerifiedArtist";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { RevenueTrendChart } from "@/components/admin/RevenueTrendChart";
import { formatPrice } from "@/lib/utils";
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
  correlationId: string;
  earnings: Section<ArtistEarnings>;
  audience: Section<ArtistAudience>;
  views: Section<ArtistArtworkViews>;
  artworkPerformance: Section<ArtworkPerformanceRow[]>;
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

function KpiCard({ label, value, onClick }: { label: string; value: string; onClick?: () => void }) {
  const content = (
    <div className="rounded-lg border border-border bg-surface p-5">
      <p className="text-caption text-muted-foreground">{label}</p>
      <p className="mt-2 font-display text-h3 text-foreground">{value}</p>
    </div>
  );
  // Clicking opens the order list for this bucket right here as a popup
  // (PaymentOrdersDialog below) instead of navigating away, with the same
  // hover lift as a hint that it's clickable.
  return onClick ? (
    <button type="button" onClick={onClick} className="focus-ring block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5">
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
      <Badge variant="outline" className="shrink-0 capitalize">
        {order.status}
      </Badge>
    </div>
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
  const orders = data?.items ?? [];

  return (
    <DialogPrimitive.Root open={filter !== null} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[min(94vw,560px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface p-6 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0">
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
          <DialogPrimitive.Title className="pr-8 text-h3 font-medium text-foreground">
            {filter ? PAYMENT_FILTER_TITLE[filter] : ""}
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="mt-0.5 text-caption text-muted-foreground">
            {data ? `${data.total} order${data.total === 1 ? "" : "s"}` : "Loading…"}
          </DialogPrimitive.Description>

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
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

const ARTWORK_PAGE_SIZE = 10;

function ArtistAnalyticsView() {
  // Defaults to "day" rather than "month": grouping 90 days of activity
  // into whole months can collapse everything into a single wide bar,
  // which reads as broken/static — daily buckets show the real shape of
  // the trend immediately, and the artist can still widen it from here.
  const [period, setPeriod] = useState<"day" | "week" | "month">("day");
  const [artworkPage, setArtworkPage] = useState(1);
  const [paymentPopup, setPaymentPopup] = useState<PaymentFilter | null>(null);
  const { data, loading, error, refresh } = useApiResource<ArtistAnalyticsResponse>(`/api/artist/analytics?period=${period}`);

  return (
    <>
      <Link href="/artist" className="focus-ring inline-flex items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" />
        Back to dashboard
      </Link>

      <p className="eyebrow mt-6">Artist dashboard</p>
      <h1 className="mt-2 font-display text-h2 text-foreground">Analytics</h1>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <p className="text-body-sm text-muted-foreground">
          Revenue, views, and sales cover the last 90 days; saves show current totals. Select revenue grouping.
        </p>
        <label className="flex flex-col gap-1.5 text-label text-foreground" htmlFor="analytics-period">
          Revenue grouping
          <select
            id="analytics-period"
            value={period}
            onChange={(event) => setPeriod(event.target.value as typeof period)}
            className="focus-ring h-11 min-w-36 rounded-md border border-border bg-surface px-4 text-body text-foreground"
          >
            <option value="day">By day</option>
            <option value="week">By week</option>
            <option value="month">By month</option>
          </select>
        </label>
      </div>

      {error ? (
        <div className="mt-6 flex items-center justify-between gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">
          <span>Couldn&apos;t load analytics: {error}</span>
          <button type="button" onClick={refresh} className="focus-ring underline underline-offset-2">
            Retry
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[88px] w-full rounded-lg" />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.earnings.unavailable || !data.earnings.data ? (
              <UnavailableCard label="Earnings" />
            ) : (
              <>
                <KpiCard
                  label="Received"
                  value={formatPrice(data.earnings.data.received, data.earnings.data.currency)}
                  onClick={() => setPaymentPopup("received")}
                />
                <KpiCard
                  label="Pending payment"
                  value={formatPrice(data.earnings.data.pendingPayment, data.earnings.data.currency)}
                  onClick={() => setPaymentPopup("pendingPayment")}
                />
                <KpiCard
                  label="Refunded"
                  value={formatPrice(data.earnings.data.refunded, data.earnings.data.currency)}
                  onClick={() => setPaymentPopup("refunded")}
                />
              </>
            )}
            {data.audience.unavailable || !data.audience.data ? (
              <UnavailableCard label="Audience" />
            ) : (
              <KpiCard
                label="Followers"
                value={`${data.audience.data.totalFollowers} (${data.audience.data.growth >= 0 ? "+" : ""}${data.audience.data.growth} vs previous ${period})`}
              />
            )}
          </div>

          <div className="mt-6 rounded-lg border border-border bg-surface p-5">
            <p className="mb-4 text-caption text-muted-foreground">Revenue trend</p>
            {data.earnings.unavailable || !data.earnings.data ? (
              <UnavailableCard label="Revenue trend" />
            ) : (
              <RevenueTrendChart
                series={data.earnings.data.trend.map((t) => ({ period: t.period, amount: t.net }))}
                currency={data.earnings.data.currency}
                from={data.earnings.data.from}
                to={data.earnings.data.to}
              />
            )}
          </div>

          <div className="mt-6 rounded-lg border border-border bg-surface p-5">
            <p className="text-caption text-muted-foreground">Conversion</p>
            {data.conversion.unavailable || !data.conversion.data ? (
              <p className="mt-2 text-body-sm text-muted-foreground">
                Unavailable — {data.conversion.reason ?? "Required analytics data is unavailable"}.
              </p>
            ) : data.conversion.data.rate === null ? (
              <p className="mt-2 text-body-sm text-muted-foreground">
                No views yet ({data.conversion.data.eligibleOrders} eligible orders, 0 unique daily views).
              </p>
            ) : (
              <>
                <p className="mt-2 font-display text-h3 text-foreground">
                  {(data.conversion.data.rate * 100).toFixed(1)}%
                </p>
                <p className="mt-1 text-body-sm text-muted-foreground">
                  {data.conversion.data.eligibleOrders} eligible orders / {data.conversion.data.views} unique daily views in the last 90 days.
                </p>
              </>
            )}
          </div>

          <div className="mt-8">
            <p className="mb-3 text-caption text-muted-foreground">Artwork performance</p>
            {data.artworkPerformance.unavailable || !data.artworkPerformance.data ? (
              <UnavailableCard label="Artwork performance" />
            ) : data.artworkPerformance.data.length === 0 ? (
              <p className="text-body-sm text-muted-foreground">No listings yet.</p>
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
        </>
      ) : null}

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

