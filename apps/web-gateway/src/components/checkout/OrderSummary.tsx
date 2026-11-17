"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { PriceDisplay } from "@/components/artwork/PriceDisplay";
import { Badge } from "@/components/ui/badge";
import { summarizeCart } from "@/lib/checkout-summary";
import { cn, formatPrice } from "@/lib/utils";
import type { Artwork } from "@/types";

const EDITION_LABEL: Record<Artwork["editionType"], string> = { original: "Original", "limited-edition": "Limited edition" };

function Row({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-4", className)}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * The checkout's "Your order": a drop that holds what is being bought and the money lines (original price, discount,
 * shipping, total). Open on a wide screen, closed on a phone where the form comes first and the summary line still shows the total.
 */
export function OrderSummary({ items, shippingLabel, orderTotal }: { items: Artwork[]; shippingLabel: string; orderTotal: number }) {
  const [open, setOpen] = React.useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 1024px)").matches);
  // Open on a wide screen, closed on a phone, and follow the screen if it crosses the breakpoint (a resized window).
  React.useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    const follow = () => setOpen(wide.matches);
    wide.addEventListener("change", follow);
    return () => wide.removeEventListener("change", follow);
  }, []);
  const currency = items[0]?.currency ?? "USD";
  const { subtotal, discount, discountPercent } = summarizeCart(items);

  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="group h-fit rounded-lg border border-border bg-surface max-lg:order-first max-lg:mb-6 lg:col-start-2 lg:row-start-2 lg:sticky lg:top-24">
      <summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg p-6 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-col gap-0.5">
          <span className="font-display text-h3 text-foreground">Your order</span>
          <span className="text-body-sm text-muted-foreground">{`${items.length} ${items.length === 1 ? "item" : "items"}`}</span>
        </span>
        <span className="flex items-center gap-2 text-body-lg font-medium tabular-nums text-foreground">
          {formatPrice(orderTotal, currency)}
          <ChevronDown aria-hidden className="size-5 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
        </span>
      </summary>

      <ul className="flex flex-col gap-6 border-t border-border p-6">
        {items.map((artwork) => {
          const facts = [artwork.medium, `${artwork.widthCm} × ${artwork.heightCm} cm`, artwork.year || null, EDITION_LABEL[artwork.editionType]].filter(Boolean).join(" · ");
          return (
            <li key={artwork.id} className="flex gap-5">
              <div className="relative size-28 shrink-0 overflow-hidden rounded-md bg-muted sm:size-40">
                <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes="160px" className="object-cover" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
                <p className="break-words text-body-lg font-medium leading-snug text-foreground">{artwork.title}</p>
                <p className="text-body text-muted-foreground">{artwork.artist}</p>
                {artwork.style.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {artwork.style.slice(0, 3).map((genre) => (
                      <Badge key={genre}>{genre}</Badge>
                    ))}
                  </div>
                ) : null}
                <p className="text-body-sm text-muted-foreground first-letter:uppercase">{facts}</p>
                <PriceDisplay price={artwork.price} currency={artwork.currency} originalPrice={artwork.originalPrice} discountPercent={artwork.discountPercent} className="text-body-lg" />
              </div>
            </li>
          );
        })}
      </ul>

      <dl className="flex flex-col gap-3 border-t border-border px-6 pb-1 pt-5 text-body text-muted-foreground">
        <Row label="Subtotal" value={formatPrice(subtotal, currency)} />
        {discount > 0 ? <Row label={discountPercent ? `Discount (−${discountPercent}%)` : "Discount"} value={`−${formatPrice(discount, currency)}`} className="text-success-foreground" /> : null}
        <Row label="Shipping" value={shippingLabel} />
      </dl>
      <div className="mx-6 mb-6 mt-4 flex items-center justify-between gap-4 border-t border-border pt-5 text-body-lg font-medium text-foreground">
        <span>Total</span>
        <span className="tabular-nums">{formatPrice(orderTotal, currency)}</span>
      </div>
    </details>
  );
}
