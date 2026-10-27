"use client";

import * as React from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, PackageOpen, Star } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, formatPrice } from "@/lib/utils";
import { useApiResource } from "@/lib/client/hooks";
import { apiFetch, requestError } from "@/lib/client/api";
import { OrderFilterBar } from "@/components/orders/OrderFilterBar";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { complaintByOrder } from "@/lib/complaint-status";
import { BUYER_STATUS, buyerOrderActions, buyerOrderCounts, filterBuyerOrders, normalizeBuyerOrders, type OrderFilter } from "@/lib/order-stage";
import { ShipmentLine } from "@/components/orders/ShipmentLine";
import { Pagination } from "@/components/ui/pagination";
import { paginate } from "@/lib/paginate";
import type { Artwork, Order, Shipment } from "@/types";

type BuyerOrder = Order & { shipment: Shipment | null };
type Report = { status: string; note?: string };
type Complaints = { items: { id: string; orderId?: string | null; status: "open" | "resolved" | "rejected"; resolutionNote?: string | null }[] };

const REPORT_STATUS: Record<string, { label: string; variant: "warning" | "success" | "neutral" }> = {
  open: { label: "Open", variant: "warning" },
  resolved: { label: "Resolved", variant: "success" },
  rejected: { label: "Rejected", variant: "neutral" },
};

function ReviewForm({ orderId }: { orderId: string }) {
  const [rating, setRating] = React.useState(5);
  const [comment, setComment] = React.useState("");
  const [submitted, setSubmitted] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (submitted) {
    return <p className="text-caption text-success-foreground">Thanks for your review!</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            aria-label={`${value} stars`}
            onClick={() => setRating(value)}
            className="focus-ring"
          >
            <Star
              className={cn(
                "size-5",
                value <= rating ? "fill-warning text-warning" : "text-subdued",
              )}
            />
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        rows={2}
        placeholder="Your comment (optional)"
        className="focus-ring w-full rounded-md border border-border bg-surface px-3 py-2 text-body-sm text-foreground placeholder:text-subdued"
      />
      <Button
        size="sm"
        className="w-fit"
        disabled={submitting}
        onClick={async () => {
          if (submitting) return;
          setSubmitting(true);
          try {
            const failed = await requestError(
              apiFetch(`/api/orders/${encodeURIComponent(orderId)}/reviews`, {
                method: "POST",
                body: JSON.stringify({ rating, comment: comment || undefined }),
              }),
              "Couldn't send your review. Please try again.",
            );
            setError(failed);
            if (!failed) setSubmitted(true);
          } finally {
            setSubmitting(false);
          }
        }}
      >
        {submitting ? "Submitting…" : "Submit review"}
      </Button>
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
    </div>
  );
}

function ComplaintForm({ orderId, onSubmitted }: { orderId: string; onSubmitted: () => void }) {
  const [reason, setReason] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (submitted) {
    return <p className="text-caption text-success-foreground">Your report has been submitted — our support team will follow up.</p>;
  }

  if (!open) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Report a problem
      </Button>
    );
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        placeholder="Describe the problem (late, lost, damaged…)"
        className="focus-ring w-full rounded-md border border-border bg-surface px-3 py-2 text-body-sm text-foreground placeholder:text-subdued"
      />
      <Button
        size="sm"
        variant="outline"
        className="w-fit"
        disabled={!reason.trim() || submitting}
        onClick={async () => {
          if (submitting) return;
          setSubmitting(true);
          try {
            const failed = await requestError(
              apiFetch(`/api/orders/${encodeURIComponent(orderId)}/complaints`, {
                method: "POST",
                body: JSON.stringify({ reason: reason.trim() }),
              }),
              "Couldn't send the report. Please try again.",
            );
            setError(failed);
            if (!failed) {
              setSubmitted(true);
              onSubmitted();
            }
          } finally {
            setSubmitting(false);
          }
        }}
      >
        {submitting ? "Submitting…" : "Submit report"}
      </Button>
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
    </div>
  );
}

function OrderRow({ order, report, onReported }: { order: BuyerOrder; report?: Report; onReported: () => void }) {
  const { data: artwork } = useApiResource<Artwork>(`/api/artworks/${encodeURIComponent(order.artworkId)}`);
  const [resuming, setResuming] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  async function continueCheckout() {
    setResuming(true);
    setActionError(null);
    try {
      const { checkoutUrl } = await apiFetch<{ checkoutUrl: string }>(`/api/orders/${encodeURIComponent(order.id)}/resume-checkout`);
      window.location.href = checkoutUrl;
    } catch {
      setActionError("This checkout link has expired. Start a new purchase to try again.");
      setResuming(false);
    }
  }

  const actions = buyerOrderActions(order.status, report?.status === "open");

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <div className="flex items-start gap-4">
        <Link href={`/artworks/${encodeURIComponent(order.artworkId)}`} aria-label={artwork ? `Open ${artwork.title}` : "Open artwork"} className="focus-ring relative block size-20 shrink-0 overflow-hidden rounded-md bg-muted sm:size-24">
          <ArtworkImage src={artwork?.imageUrl ?? ""} alt={artwork?.title ?? ""} fill sizes="96px" className="object-cover" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-body font-medium text-foreground">{artwork?.title ?? order.artworkId}</p>
          <p className="text-caption text-muted-foreground">
            {formatPrice(order.totalAmount, order.currency)} ·{" "}
            {new Date(order.createdAt).toLocaleDateString("en-US")}
          </p>
        </div>
        <Badge variant={BUYER_STATUS[order.status].variant} className="shrink-0">{BUYER_STATUS[order.status].label}</Badge>
      </div>

      <ShipmentLine status={order.status} shipment={order.shipment} />

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {actions.continueCheckout ? (
          <Button size="sm" disabled={resuming} onClick={continueCheckout}>
            {resuming ? "Opening checkout…" : "Continue checkout"}
          </Button>
        ) : null}
        {actions.report ? <ComplaintForm orderId={order.id} onSubmitted={onReported} /> : null}
      </div>
      {report ? (
        <p className="mt-3 text-body-sm text-muted-foreground">
          Report: <Badge variant={REPORT_STATUS[report.status]?.variant ?? "neutral"}>{REPORT_STATUS[report.status]?.label ?? report.status}</Badge>
          {report.note ? <span className="ml-2 text-foreground">{report.note}</span> : null}
        </p>
      ) : null}
      {actionError ? <p role="alert" className="mt-2 text-caption text-destructive">{actionError}</p> : null}

      {actions.review ? (
        <div className="mt-4 border-t border-border pt-4">
          <ReviewForm orderId={order.id} />
        </div>
      ) : null}
    </div>
  );
}

const ORDERS_PER_PAGE = 10;

function OrdersView() {
  const { data, loading, error, refresh } = useApiResource<{ items: BuyerOrder[]; total: number }>("/api/orders");
  const searchParams = useSearchParams();
  const justPlaced = searchParams.get("success") === "1";
  const [filter, setFilter] = React.useState<OrderFilter>("all");
  const orders = React.useMemo(() => normalizeBuyerOrders(data?.items ?? []), [data]);
  const { data: complaints, refresh: refreshComplaints } = useApiResource<Complaints>("/api/complaints/mine");
  const reports = React.useMemo(() => complaintByOrder(complaints?.items ?? []), [complaints]);
  const reportedOrderIds = React.useMemo(() => new Set(reports.keys()), [reports]);
  const visible = filterBuyerOrders(orders, filter, reportedOrderIds);
  // 10 orders a page; picking another filter starts again at page 1.
  const [page, setPage] = React.useState(1);
  const { items: pageOrders, page: currentPage, totalPages } = paginate(visible, page, ORDERS_PER_PAGE);

  return (
    <>
      {justPlaced ? (
        <p
          role="status"
          className="mb-6 rounded-md border border-success bg-success-soft px-3 py-2 text-body-sm text-success-foreground"
        >
          Order placed successfully! The artist has been notified.
        </p>
      ) : null}

      {loading ? (
        <div className="flex flex-col gap-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-lg" />
          ))}
        </div>
      ) : error ? (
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
      ) : orders.length === 0 ? (
        <EmptyState
          icon={PackageOpen}
          title="No orders yet"
          description="Your orders will show up here after checkout."
          action={
            <Button asChild variant="outline">
              <Link href="/artworks">Browse artworks</Link>
            </Button>
          }
        />
      ) : (
        <>
          <OrderFilterBar counts={buyerOrderCounts(orders, reportedOrderIds)} value={filter} onChange={(next) => { setFilter(next); setPage(1); }} />
          {visible.length === 0 ? (
            <EmptyState
              icon={PackageOpen}
              title="No orders here"
              action={
                <Button variant="outline" onClick={() => setFilter("all")}>
                  Show all orders
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-4">
              {pageOrders.map((order) => (
                <OrderRow key={order.id} order={order} report={reports.get(order.id)} onReported={refreshComplaints} />
              ))}
              <div className="mt-2">
                <p className="mb-3 text-center text-caption text-muted-foreground">
                  Showing {(currentPage - 1) * ORDERS_PER_PAGE + 1}–{(currentPage - 1) * ORDERS_PER_PAGE + pageOrders.length} of {visible.length}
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
        </>
      )}
    </>
  );
}

export default function OrdersPage() {
  return (
    <PageContainer className="py-10">
      <h1 className="font-display text-h1 text-foreground">Orders</h1>
      <div className="mt-8">
        <RequireRole role={["buyer", "artist", "admin"]}>
          <Suspense fallback={null}>
            <OrdersView />
          </Suspense>
        </RequireRole>
      </div>
    </PageContainer>
  );
}
