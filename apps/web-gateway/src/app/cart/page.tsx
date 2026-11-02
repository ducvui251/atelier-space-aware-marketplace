"use client";

import * as React from "react";
import Link from "next/link";
import { ShoppingBag, X } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/utils";
import { PriceDisplay } from "@/components/artwork/PriceDisplay";
import { useCart } from "@/lib/client/hooks";
import { listState } from "@/lib/client/list-state";

function CartView() {
  const { items, total, loading, removeFromCart, refresh } = useCart();
  // Prices can change while the page sits in the cart (a sale ends or starts); always show the current ones.
  React.useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const state = listState(loading, items.length);
  if (state === "loading") {
    return (
      <div role="status" aria-busy="true" className="grid gap-10 lg:grid-cols-[1fr_320px]">
        <span className="sr-only">Loading your cart</span>
        <div className="flex flex-col gap-4">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-32 w-full rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    );
  }

  if (state === "empty") {
    return (
      <EmptyState
        icon={ShoppingBag}
        title="Your cart is empty"
        description="Add an artwork to your cart to continue to checkout."
        action={
          <Button asChild variant="outline">
            <Link href="/artworks">Browse artworks</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_320px]">
      <div className="flex flex-col gap-4">
        {items.map((artwork) => (
          <div key={artwork.id} className="flex gap-4 rounded-lg border border-border bg-surface p-4">
            <div className="relative size-24 shrink-0 overflow-hidden rounded-md bg-muted">
              <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes="96px" className="object-cover" />
            </div>
            <div className="flex flex-1 flex-col justify-between">
              <div>
                <Link
                  href={`/artworks/${artwork.id}`}
                  className="focus-ring font-display text-h3 text-foreground hover:underline"
                >
                  {artwork.title}
                </Link>
                <p className="text-body-sm text-muted-foreground">{artwork.artist}</p>
              </div>
              <div className="flex items-center justify-between">
                <PriceDisplay price={artwork.price} currency={artwork.currency} originalPrice={artwork.originalPrice} discountPercent={artwork.discountPercent} className="text-body" />
                <button
                  type="button"
                  aria-label="Remove from cart"
                  onClick={() => removeFromCart(artwork.id)}
                  className="focus-ring flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <aside className="h-fit rounded-lg border border-border bg-surface p-5">
        <p className="eyebrow mb-3">Order summary</p>
        <div className="flex items-center justify-between text-body">
          <span className="text-muted-foreground">Subtotal</span>
          <span className="font-medium text-foreground">
            {formatPrice(total, items[0]?.currency ?? "USD")}
          </span>
        </div>
        <Button asChild size="lg" className="mt-5 w-full">
          <Link href="/checkout">Proceed to checkout</Link>
        </Button>
      </aside>
    </div>
  );
}

export default function CartPage() {
  return (
    <PageContainer className="py-10">
      <h1 className="font-display text-h1 text-foreground">Cart</h1>
      <div className="mt-8">
        <RequireRole role={["buyer", "artist", "admin"]}>
          <CartView />
        </RequireRole>
      </div>
    </PageContainer>
  );
}
