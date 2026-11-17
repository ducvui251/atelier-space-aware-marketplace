"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, PackageOpen, X } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { RequireVerifiedArtist } from "@/components/auth/RequireVerifiedArtist";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DateRangeFilter, DateRangeNote, localDay, useDateRange } from "@/components/ui/date-range-filter";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice, latestUnpaidOnly } from "@/lib/utils";
import { useApiResource } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Pagination } from "@/components/ui/pagination";
import { BulkShipBarView, type BulkShipState } from "@/components/orders/BulkShipBar";
import { shipInSequence } from "@/lib/bulk-ship";
import { paginate } from "@/lib/paginate";
import { autoCompleteAt, RETURN_STATUS_LABEL, STAGES, stageOf, treatExpiredAsCancelled, type Stage } from "@/lib/order-stage";
import { TrackingPanel } from "@/components/orders/TrackingPanel";
import type { Artwork, Order, Shipment } from "@/types";

type ArtistOrder = Order & { shipment: Shipment | null; paymentStatus: string | null };

function ShipForm({ orderId, onShipped }: { orderId: string; onShipped: () => void }) {
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      // The server assigns the carrier and tracking number itself (a
      // simulated waybill for now, a real carrier API later) — the artist
      // no longer types in a tracking number by hand.
      await apiFetch(`/api/artist/orders/${encodeURIComponent(orderId)}/ship`, { method: "POST", body: JSON.stringify({}) });
      onShipped();
    } catch {
      setError("Couldn't mark this order as shipped. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <Button size="sm" disabled={submitting} onClick={submit}>
        {submitting ? "Generating waybill…" : "Mark as shipped"}
      </Button>
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
    </div>
  );
}

function ArtistOrderRow({ order, onChanged, selection }: { order: ArtistOrder; onChanged: () => void; selection?: { checked: boolean; disabled: boolean; onToggle: () => void } }) {
  const { data: artwork } = useApiResource<Artwork>(`/api/artworks/${encodeURIComponent(order.artworkId)}`);

  return (
    <div className="flex flex-wrap gap-4 rounded-lg border border-border bg-surface p-5 sm:flex-nowrap">
      {selection ? (
        <input
          type="checkbox"
          checked={selection.checked}
          disabled={selection.disabled}
          onChange={selection.onToggle}
          aria-label={`Select order ${order.id.slice(0, 6).toUpperCase()}`}
          className="mt-1 size-5 shrink-0 self-start"
        />
      ) : null}
      <div className="relative size-32 shrink-0 overflow-hidden rounded-md bg-muted">
        <ArtworkImage src={artwork?.imageUrl ?? ""} alt={artwork?.title ?? ""} fill sizes="128px" className="object-cover" />
      </div>
      <div className="min-w-[12rem] flex-1">
        <p className="text-h3 font-medium text-foreground">{artwork?.title ?? order.artworkId}</p>
        <p className="mt-1 text-body text-muted-foreground">
          #{order.id.slice(0, 6).toUpperCase()} · {formatPrice(order.totalAmount, order.currency)} · {new Date(order.createdAt).toLocaleDateString("en-US")}
        </p>
        <p className="mt-3 text-body text-foreground">
          Ship to: {order.shippingAddress.fullName}, {order.shippingAddress.address}, {order.shippingAddress.city}
        </p>
        {order.shipment ? (
          <p className="mt-2 flex flex-wrap items-center gap-x-3 text-body-sm text-muted-foreground">
            <span>Shipment: {order.shipment.carrier} · {order.shipment.trackingNumber} · {order.shipment.status}</span>
            {order.shipment.trackingUrl ? (
              <a href={order.shipment.trackingUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
                Track
              </a>
            ) : null}
            {order.shipment.labelUrl ? (
              <a href={order.shipment.labelUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
                Print label
              </a>
            ) : null}
          </p>
        ) : null}
        {order.status === "shipped" && autoCompleteAt(order) ? (
          <p className="mt-2 text-body-sm text-muted-foreground">Waiting for the buyer to confirm. Completes automatically on {autoCompleteAt(order)!.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.</p>
        ) : null}
        {order.returnStatus ? <p className="mt-2 text-body-sm text-foreground">Buyer: {RETURN_STATUS_LABEL[order.returnStatus]}</p> : null}
        {order.shipment?.trackingNumber ? (
          <div className="mt-2">
            <TrackingPanel fetchUrl={`/api/artist/orders/${encodeURIComponent(order.id)}/tracking`} hasTrackingLink={Boolean(order.shipment?.trackingUrl)} />
          </div>
        ) : null}
      </div>
      <div className="flex flex-col items-start gap-4 sm:items-end">
        <Badge variant={STAGES[stageOf(order)].variant} className="px-4 py-1.5 text-body-sm">{STAGES[stageOf(order)].label}</Badge>
        {order.status === "paid" ? <ShipForm orderId={order.id} onShipped={onChanged} /> : null}
      </div>
    </div>
  );
}

const PAYMENT_FILTER_LABEL: Record<string, string> = {
  received: "Received",
  pendingPayment: "Pending payment",
  refunded: "Refunded",
};

function isPaymentFilter(value: string | null): value is "received" | "pendingPayment" | "refunded" {
  return value === "received" || value === "pendingPayment" || value === "refunded";
}

const ORDERS_PER_PAGE = 10;

function ArtistOrdersView() {
  const searchParams = useSearchParams();
  const rawFilter = searchParams.get("paymentFilter");
  const paymentFilter = isPaymentFilter(rawFilter) ? rawFilter : null;
  const { data, loading, error, refresh } = useApiResource<{ items: ArtistOrder[]; total: number }>(
    `/api/artist/orders${paymentFilter ? `?paymentFilter=${paymentFilter}` : ""}`,
  );
  const [tab, setTab] = React.useState<Stage | "all">("all");
  const range = useDateRange();
  const { from, to } = range;
  // Local calendar day of the order as YYYY-MM-DD (en-CA), so it compares as a string with the date range.
  // An unpaid order past the checkout window is abandoned: it counts as cancelled (so it leaves Unpaid and the one-cancelled-per-buyer rule applies).
  const all = latestUnpaidOnly(treatExpiredAsCancelled(data?.items ?? [])).filter((o) => {
    const day = localDay(new Date(o.createdAt));
    return (!from || day >= from) && (!to || day <= to);
  });
  const count = (t: Stage | "all") => (t === "all" ? all.length : all.filter((o) => stageOf(o) === t).length);
  const filtered = tab === "all" ? all : all.filter((o) => stageOf(o) === tab);
  // 10 orders a page; a new tab, date range or payment filter starts again at page 1.
  const [page, setPage] = React.useState(1);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [bulk, setBulk] = React.useState<BulkShipState>({ confirming: null, progress: null, result: null });
  React.useEffect(() => {
    setPage(1);
    setSelected([]);
    setBulk((current) => (current.progress ? current : { confirming: null, progress: null, result: null }));
  }, [tab, from, to, paymentFilter]);
  const { items: orders, page: currentPage, totalPages } = paginate(filtered, page, ORDERS_PER_PAGE);

  // Bulk shipping: only the To ship tab, only orders that are paid and waiting. "All" is every such order in the tab (all pages).
  const toShipIds = tab === "toShip" ? filtered.filter((o) => o.status === "paid").map((o) => o.id) : [];
  const chosen = selected.filter((id) => toShipIds.includes(id));
  const pageIds = orders.filter((o) => o.status === "paid").map((o) => o.id);
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => chosen.includes(id));
  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));

  async function runBulk() {
    const ids = bulk.confirming === "all" ? toShipIds : chosen;
    if (ids.length === 0) return;
    setBulk({ confirming: null, progress: { done: 0, total: ids.length }, result: null });
    const outcome = await shipInSequence(
      ids,
      (id) => apiFetch(`/api/artist/orders/${encodeURIComponent(id)}/ship`, { method: "POST", body: JSON.stringify({}) }),
      (done, total) => setBulk((current) => ({ ...current, progress: { done, total } })),
    );
    setBulk({ confirming: null, progress: null, result: { shipped: outcome.shipped.length, failed: outcome.failed } });
    setSelected([]);
    refresh();
  }

  return (
    <div>
      <Link href="/artist" className="focus-ring inline-flex items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" />
        Back to dashboard
      </Link>
      <AdminPageTitle>Your orders</AdminPageTitle>
      {paymentFilter ? (
        <div className="mt-6 flex justify-end">
          <Link
            href="/artist/orders"
            className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-caption text-foreground transition-colors hover:bg-muted"
          >
            {PAYMENT_FILTER_LABEL[paymentFilter]}
            <X className="size-3.5" />
          </Link>
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div role="tablist" className="flex flex-wrap gap-2">
          {(["all", "toShip", "shipped", "completed", "unpaid", "cancelled"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`focus-ring rounded-full border px-5 py-2.5 text-body transition-colors ${tab === t ? "border-foreground bg-foreground text-background" : "border-border bg-surface text-foreground hover:bg-muted"}`}
            >
              {t === "all" ? "All" : STAGES[t].label} <span className="opacity-60">{count(t)}</span>
            </button>
          ))}
        </div>
        <DateRangeFilter {...range} />
      </div>
      <DateRangeNote from={from} to={to} count={all.length} />

      {loading ? (
        <div className="mt-10 flex flex-col gap-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-lg" />
          ))}
        </div>
      ) : error ? (
        <div className="mt-10">
          <EmptyState
            icon={AlertTriangle}
            title="Couldn't load your orders"
            description={error}
            action={
              <Button variant="outline" onClick={refresh}>
                Retry
              </Button>
            }
          />
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={PackageOpen}
            title={from || to ? "No orders in this date range" : tab !== "all" ? "No orders in this tab" : paymentFilter ? `No ${PAYMENT_FILTER_LABEL[paymentFilter].toLowerCase()} orders` : "No orders yet"}
            description={from || to ? "Try a wider date range, or clear the dates." : paymentFilter ? "Try clearing the filter to see every order." : "Orders for your artwork will show up here."}
          />
        </div>
      ) : (
        <div className="mt-10 flex flex-col gap-4">
          {tab === "toShip" ? (
            <BulkShipBarView
              selected={chosen.length}
              total={toShipIds.length}
              allOnPageSelected={allOnPageSelected}
              state={bulk}
              onTogglePage={() => setSelected((current) => (allOnPageSelected ? current.filter((id) => !pageIds.includes(id)) : [...new Set([...current, ...pageIds])]))}
              onAsk={(which) => setBulk({ confirming: which, progress: null, result: null })}
              onCancel={() => setBulk((current) => ({ ...current, confirming: null }))}
              onConfirm={() => void runBulk()}
            />
          ) : null}
          {orders.map((order) => (
            <ArtistOrderRow
              key={order.id}
              order={order}
              onChanged={refresh}
              selection={tab === "toShip" && order.status === "paid" ? { checked: chosen.includes(order.id), disabled: bulk.progress !== null, onToggle: () => toggle(order.id) } : undefined}
            />
          ))}
          <div className="mt-2">
            <p className="mb-3 text-center text-caption text-muted-foreground">
              Showing {(currentPage - 1) * ORDERS_PER_PAGE + 1}–{(currentPage - 1) * ORDERS_PER_PAGE + orders.length} of {filtered.length}
            </p>
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              label="Order pages"
              onPageChange={(next) => {
                setPage(next);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function ArtistOrdersPage() {
  return (
    <PageContainer className="py-16">
      <RequireRole role="artist">
        <RequireVerifiedArtist>
          <React.Suspense fallback={null}>
            <ArtistOrdersView />
          </React.Suspense>
        </RequireVerifiedArtist>
      </RequireRole>
    </PageContainer>
  );
}
