"use client";

import * as React from "react";
import Link from "next/link";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, X } from "lucide-react";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { buyerStatusOf } from "@/lib/order-stage";
import { orderSteps, paymentMethodLabel } from "@/lib/order-steps";
import { formatPrice } from "@/lib/utils";
import type { Artwork, Order, Shipment } from "@/types";

type DetailOrder = Order & { shipment: Shipment | null; paymentStatus?: string | null; paymentProvider?: string | null };

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-muted/30 p-4">
      <p className="eyebrow">{title}</p>
      <div className="mt-2 flex flex-col gap-1 text-body-sm text-foreground">{children}</div>
    </section>
  );
}

/** Everything the buyer has on one order: its progress, where it goes, how it is shipped and how it was paid. */
export function OrderDetailDialog({ order, artwork }: { order: DetailOrder; artwork: Artwork | null | undefined }) {
  const address = order.shippingAddress;
  const status = buyerStatusOf(order);
  const { shipment } = order;
  return (
    <DialogPrimitive.Root>
      <DialogPrimitive.Trigger asChild>
        {/* covers the order's picture, title and status: the parent is `relative` */}
        <button type="button" aria-label={`View details of ${artwork?.title ?? "this order"}`} className="focus-ring absolute inset-0 z-10 cursor-pointer rounded-md" />
      </DialogPrimitive.Trigger>
      {/* The storefront's glass tokens live on .stage-sheet inside [data-stage], so the popup mounts there with that class.
          The class sits on the overlay, which wraps the content: it has its own exit animation, so Radix waits for it
          before unmounting. Inline position/z-index because .stage-sheet's own CSS beats the utility classes. */}
      <DialogPrimitive.Portal container={typeof document === "undefined" ? undefined : document.querySelector<HTMLElement>("[data-stage]")}>
        <DialogPrimitive.Overlay
          className="stage-sheet inset-0 bg-black/60 duration-300 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0"
          style={{ position: "fixed", zIndex: 50 }}
        >
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(94vw,680px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-surface p-6 shadow-lg backdrop-blur-xl duration-300 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-bottom-4 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95">
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>

          <div className="flex items-start gap-4 pr-8">
            <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
              <ArtworkImage src={artwork?.imageUrl ?? ""} alt={artwork?.title ?? ""} fill sizes="64px" className="object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="truncate text-h3 font-medium text-foreground">{artwork?.title ?? "Order"}</DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-0.5 break-all text-caption text-muted-foreground">Order {order.id}</DialogPrimitive.Description>
              <Badge variant={status.variant} className="mt-2">{status.label}</Badge>
            </div>
          </div>

          <ol className="mt-6 flex border-y border-border py-5">
            {orderSteps(order).map((step, index) => (
              <li key={step.label} className="relative flex flex-1 flex-col items-center gap-2 text-center">
                {index ? <span aria-hidden className={`absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2 ${step.done ? "bg-success" : "bg-border"}`} /> : null}
                <span className={`relative flex size-8 items-center justify-center rounded-full border-2 bg-inverse ${step.done ? "border-success text-success-foreground" : "border-border text-muted-foreground"}`}>
                  {step.done ? <Check className="size-4" /> : index + 1}
                </span>
                <span className="text-caption font-medium text-foreground">{step.label}</span>
                {step.at ? <span className="text-caption text-muted-foreground">{when(step.at)}</span> : null}
              </li>
            ))}
          </ol>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Section title="Delivery address">
              <p className="font-medium">{address.fullName}</p>
              <p className="text-muted-foreground">{address.phone || "—"}</p>
              <p className="text-muted-foreground">
                {[address.address, address.city, address.state, address.postalCode, address.country].filter(Boolean).join(", ")}
              </p>
            </Section>
            <Section title="Shipping">
              {shipment?.trackingNumber ? (
                <>
                  <p>{shipment.carrier} · {shipment.trackingNumber}</p>
                  {shipment.trackingUrl ? <a href={shipment.trackingUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">Track shipment</a> : null}
                </>
              ) : (
                <p className="text-muted-foreground">{order.status === "cancelled" ? "This order will not be shipped." : "Not shipped yet."}</p>
              )}
            </Section>
          </div>

          <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 rounded-lg border border-border bg-muted/30 p-4 text-body-sm">
            <dt className="text-muted-foreground">Edition</dt>
            <dd className="text-right capitalize text-foreground">{order.editionType.replace("_", " ")}</dd>
            <dt className="text-muted-foreground">Payment method</dt>
            <dd className="text-right text-foreground">{paymentMethodLabel(order.paymentProvider)}</dd>
            <dt className="font-medium text-foreground">Order total (incl. shipping)</dt>
            <dd className="text-right text-h3 font-medium text-foreground">{formatPrice(order.totalAmount, order.currency)}</dd>
          </dl>

          <div className="mt-5 flex justify-end">
            <Button asChild variant="outline" size="sm"><Link href={`/artworks/${encodeURIComponent(order.artworkId)}`}>View artwork</Link></Button>
          </div>
        </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
