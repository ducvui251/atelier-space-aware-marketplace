"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, PackageOpen, X } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { RequireVerifiedArtist } from "@/components/auth/RequireVerifiedArtist";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice } from "@/lib/utils";
import { useApiResource } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import { TrackingPanel } from "@/components/orders/TrackingPanel";
import type { Artwork, Order, Shipment } from "@/types";

type ArtistOrder = Order & { shipment: Shipment | null; paymentStatus: string | null };

function ShipForm({ orderId, onShipped }: { orderId: string; onShipped: () => void }) {
  const [submitting, setSubmitting] = React.useState(false);

  async function submit() {
    setSubmitting(true);
    try {
      // The server assigns the carrier and tracking number itself (a
      // simulated waybill for now, a real carrier API later) — the artist
      // no longer types in a tracking number by hand.
      await apiFetch(`/api/artist/orders/${encodeURIComponent(orderId)}/ship`, { method: "POST", body: JSON.stringify({}) });
      onShipped();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Button size="sm" disabled={submitting} onClick={submit}>
      {submitting ? "Generating waybill…" : "Mark as shipped"}
    </Button>
  );
}

function ArtistOrderRow({ order, onChanged }: { order: ArtistOrder; onChanged: () => void }) {
  const { data: artwork } = useApiResource<Artwork>(`/api/artworks/${encodeURIComponent(order.artworkId)}`);

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-body font-medium text-foreground">{artwork?.title ?? order.artworkId}</p>
          <p className="text-caption text-muted-foreground">
            {formatPrice(order.totalAmount, order.currency)} ·{" "}
            {new Date(order.createdAt).toLocaleDateString("en-US")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="capitalize">
            {order.status}
          </Badge>
          <Badge variant={order.paymentStatus === "success" ? "success" : order.paymentStatus === "refunded" ? "destructive" : "warning"} className="capitalize">
            {order.paymentStatus === "success" ? "received" : order.paymentStatus === "refunded" ? "refunded" : "pending payment"}
          </Badge>
        </div>
      </div>
      <p className="mt-3 text-body-sm text-muted-foreground">
        Ship to: {order.shippingAddress.fullName}, {order.shippingAddress.address}, {order.shippingAddress.city}
      </p>
      {order.shipment ? (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 text-caption text-muted-foreground">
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
      {order.shipment?.trackingNumber ? (
        <div className="mt-2">
          <TrackingPanel fetchUrl={`/api/artist/orders/${encodeURIComponent(order.id)}/tracking`} hasTrackingLink={Boolean(order.shipment?.trackingUrl)} />
        </div>
      ) : null}
      {order.status === "paid" ? (
        <div className="mt-4">
          <ShipForm orderId={order.id} onShipped={onChanged} />
        </div>
      ) : null}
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

function ArtistOrdersView() {
  const searchParams = useSearchParams();
  const rawFilter = searchParams.get("paymentFilter");
  const paymentFilter = isPaymentFilter(rawFilter) ? rawFilter : null;
  const { data, loading, error, refresh } = useApiResource<{ items: ArtistOrder[]; total: number }>(
    `/api/artist/orders${paymentFilter ? `?paymentFilter=${paymentFilter}` : ""}`,
  );
  const orders = data?.items ?? [];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-h2 text-foreground">Your orders</h1>
        {paymentFilter ? (
          <Link
            href="/artist/orders"
            className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-caption text-foreground transition-colors hover:bg-muted"
          >
            {PAYMENT_FILTER_LABEL[paymentFilter]}
            <X className="size-3.5" />
          </Link>
        ) : null}
      </div>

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
            title={paymentFilter ? `No ${PAYMENT_FILTER_LABEL[paymentFilter].toLowerCase()} orders` : "No orders yet"}
            description={paymentFilter ? "Try clearing the filter to see every order." : "Orders for your artwork will show up here."}
          />
        </div>
      ) : (
        <div className="mt-10 flex flex-col gap-4">
          {orders.map((order) => (
            <ArtistOrderRow key={order.id} order={order} onChanged={refresh} />
          ))}
        </div>
      )}
    </>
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
