"use client";

import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ShoppingBag } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { cn, formatPrice } from "@/lib/utils";
import { PriceDisplay } from "@/components/artwork/PriceDisplay";
import { useApiResource, useAuth, useCart } from "@/lib/client/hooks";
import { AddressPickerView } from "@/components/checkout/AddressPicker";
import { NEW_ADDRESS, initialSelection, isSavedAlready, toCheckoutValues, type SavedAddress } from "@/lib/address-book";
import { apiFetch, ApiError } from "@/lib/client/api";
import { addressChoicePending, listState } from "@/lib/client/list-state";
import type { ShippingQuote } from "@/types";

const QUOTE_DEBOUNCE_MS = 500;
const ADDRESS_WAIT_MS = 6000;

const checkoutSchema = z.object({
  fullName: z.string().trim().min(1, "Required"),
  address: z.string().trim().min(1, "Required"),
  city: z.string().trim().min(1, "Required"),
  postalCode: z.string().trim().min(1, "Required"),
  country: z.string().trim().length(2, "Use a 2-letter code, e.g. US"),
  state: z.string().trim().optional(),
  phone: z.string().trim().min(1, "Required"),
  method: z.enum(["card", "wallet"]),
});

type CheckoutFormValues = z.infer<typeof checkoutSchema>;

/** Where the address choice goes until the saved addresses are known: no plain form to flash and be replaced by the picker. */
function AddressChoiceSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-2">
      <span className="sr-only">Loading your addresses</span>
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-20 w-full rounded-lg" />
      <Skeleton className="h-12 w-full rounded-lg" />
    </div>
  );
}

function CheckoutView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { items, total, loading: cartLoading, refresh: refreshCart } = useCart();
  // The summary must show what Stripe will charge now, not what the cart held when it was last loaded.
  React.useEffect(() => {
    void refreshCart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { currentUser } = useAuth();
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [checkoutConflict, setCheckoutConflict] = React.useState(false);
  const [cancelledNotice, setCancelledNotice] = React.useState(false);
  const [shippingQuote, setShippingQuote] = React.useState<ShippingQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = React.useState(false);
  // Saved addresses (customers only): the default is preselected; "new address" shows the plain form.
  const { data: saved, loading: addressesLoading } = useApiResource<{ items: SavedAddress[] }>(currentUser?.role === "buyer" ? "/api/account/addresses" : null);
  const addresses = saved?.items ?? [];
  const [selected, setSelected] = React.useState<string | null>(null);
  // A request that hangs must not leave the checkout stuck behind a skeleton: after a few seconds the plain form takes over.
  const [waitedTooLong, setWaitedTooLong] = React.useState(false);
  React.useEffect(() => {
    if (!addressesLoading) return;
    const timer = setTimeout(() => setWaitedTooLong(true), ADDRESS_WAIT_MS);
    return () => clearTimeout(timer);
  }, [addressesLoading]);
  const addressesPending = !waitedTooLong && addressChoicePending({ buyer: currentUser?.role === "buyer", loading: addressesLoading, loaded: saved !== null, selected });
  const [saveNew, setSaveNew] = React.useState(true);
  const savedThisVisit = React.useRef(false); // a retry after a failed payment attempt must not save the same address again

  React.useEffect(() => {
    const sessionId = searchParams.get("session_id");
    if (searchParams.get("cancelled") !== "1" || !sessionId) return;
    apiFetch("/api/checkout/cancel", { method: "POST", body: JSON.stringify({ sessionId }) })
      .then(() => setCancelledNotice(true))
      .catch(() => undefined)
      .finally(() => router.replace("/checkout"));
    // Intentionally runs once on mount only — the query params that trigger
    // this are a one-time landing signal from Stripe's cancel_url, not
    // ongoing state to react to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      fullName: currentUser?.fullName ?? "",
      phone: currentUser?.phone ?? "",
      address: "",
      city: "",
      postalCode: "",
      country: "",
      state: "",
      method: "card",
    },
  });

  // Once the saved addresses arrive, start on the default one (and fill the form from it).
  React.useEffect(() => {
    if (saved && selected === null) {
      // If the customer already started typing a new address, theirs wins over the default.
      const typing = (getValues("address") ?? "").trim() !== "";
      const first = typing ? NEW_ADDRESS : initialSelection(saved.items);
      setSelected(first);
      const chosen = saved.items.find((a) => a.id === first);
      if (chosen) fillFrom(chosen);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

  function fillFrom(address: SavedAddress) {
    for (const [key, value] of Object.entries(toCheckoutValues(address))) setValue(key as keyof CheckoutFormValues, value, { shouldValidate: true });
  }

  function choose(value: string) {
    setSelected(value);
    const chosen = addresses.find((a) => a.id === value);
    if (chosen) {
      fillFrom(chosen);
      return;
    }
    // A new address starts empty (the name and phone of the account are a fair first guess).
    for (const key of ["address", "city", "postalCode", "country", "state"] as const) setValue(key, "");
    setValue("fullName", currentUser?.fullName ?? "");
    setValue("phone", currentUser?.phone ?? "");
  }

  const usingSaved = addresses.length > 0 && selected !== null && selected !== NEW_ADDRESS;
  const postalCode = watch("postalCode");
  const country = watch("country");
  const itemIds = React.useMemo(() => items.map((item) => item.id).join(","), [items]);

  React.useEffect(() => {
    if (!postalCode?.trim() || country?.trim().length !== 2 || !itemIds) {
      setShippingQuote(null);
      return;
    }
    const timeout = setTimeout(() => {
      setQuoteLoading(true);
      apiFetch<ShippingQuote>("/api/shipping/quote", {
        method: "POST",
        body: JSON.stringify({ artworkIds: itemIds.split(","), buyerPostalCode: postalCode.trim(), buyerCountry: country.trim() }),
      })
        .then(setShippingQuote)
        .catch(() => setShippingQuote(null))
        .finally(() => setQuoteLoading(false));
    }, QUOTE_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [postalCode, country, itemIds]);

  const shippingTotal = shippingQuote?.totalAmount ?? 0;
  const orderTotal = total + shippingTotal;

  const cartView = listState(cartLoading, items.length);
  if (cartView === "loading") {
    return (
      <div role="status" aria-busy="true" className="grid gap-10 lg:grid-cols-[1fr_320px]">
        <span className="sr-only">Loading checkout</span>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
        <Skeleton className="h-52 w-full rounded-lg" />
      </div>
    );
  }
  if (cartView === "empty") {
    return (
      <>
        {cancelledNotice ? (
          <p role="status" className="mb-6 rounded-md border border-border bg-muted/50 px-3 py-2 text-body-sm text-muted-foreground">
            Checkout cancelled — the artwork has been released.
          </p>
        ) : null}
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Add an artwork to your cart before checking out."
          action={
            <Button asChild variant="outline">
              <Link href="/artworks">Browse artworks</Link>
            </Button>
          }
        />
      </>
    );
  }

  async function onSubmit(values: CheckoutFormValues) {
    setFormError(null);
    setCheckoutConflict(false);
    setSubmitting(true);
    try {
      const typed = { fullName: values.fullName, address: values.address, city: values.city, postalCode: values.postalCode, country: values.country.toUpperCase(), state: values.state ?? "", phone: values.phone };
      if (!usingSaved && saveNew && currentUser?.role === "buyer" && !savedThisVisit.current && !isSavedAlready(addresses, typed)) {
        savedThisVisit.current = true;
        // A courtesy: failing to save (limit reached, offline) must never stop the purchase.
        await apiFetch("/api/account/addresses", { method: "POST", body: JSON.stringify(typed) }).catch(() => undefined);
      }
      const result = await apiFetch<{ checkoutUrl?: string }>("/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          shippingAddress: {
            fullName: values.fullName,
            address: values.address,
            city: values.city,
            postalCode: values.postalCode,
            country: values.country,
            state: values.state,
            phone: values.phone,
          },
          method: values.method,
        }),
      });
      await refreshCart();
      if (result.checkoutUrl) {
        window.location.href = result.checkoutUrl;
        return;
      }
      router.push("/orders?success=1");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Checkout failed. Please try again.";
      setFormError(message);
      if (error instanceof ApiError && error.status === 409) setCheckoutConflict(true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_320px]">
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        {cancelledNotice ? (
          <p role="status" className="rounded-md border border-border bg-muted/50 px-3 py-2 text-body-sm text-muted-foreground">
            Checkout cancelled — the artwork has been released.
          </p>
        ) : null}

        <p className="eyebrow">Shipping address</p>
        {addressesPending ? <AddressChoiceSkeleton /> : <AddressPickerView addresses={addresses} selected={selected ?? NEW_ADDRESS} onSelect={choose} />}
        {addressesPending || usingSaved ? null : (
          <>
          <Field label="Full name" error={errors.fullName?.message}>
            <Input {...register("fullName")} className={cn(errors.fullName && "border-destructive")} />
          </Field>
          <Field label="Address" error={errors.address?.message}>
            <Input {...register("address")} className={cn(errors.address && "border-destructive")} />
          </Field>
          <Field label="City" error={errors.city?.message}>
            <Input {...register("city")} className={cn(errors.city && "border-destructive")} />
          </Field>
          <Field label="Postal code" error={errors.postalCode?.message}>
            <Input {...register("postalCode")} className={cn(errors.postalCode && "border-destructive")} />
          </Field>
          <Field label="Country (2-letter code, e.g. US)" error={errors.country?.message}>
            <Input {...register("country")} maxLength={2} placeholder="US" className={cn(errors.country && "border-destructive")} />
          </Field>
          <Field label="State/province (if applicable)" error={errors.state?.message}>
            <Input {...register("state")} placeholder="e.g. CA" className={cn(errors.state && "border-destructive")} />
          </Field>
          <Field label="Phone number" error={errors.phone?.message}>
            <Input {...register("phone")} className={cn(errors.phone && "border-destructive")} />
          </Field>
            {currentUser?.role === "buyer" ? (
              <label className="flex items-center gap-2 text-body-sm text-foreground">
                <input type="checkbox" checked={saveNew} onChange={(event) => setSaveNew(event.target.checked)} className="size-4" />
                Save this address to my account
              </label>
            ) : null}
          </>
        )}

        <p className="eyebrow mt-4">Payment</p>
        <Field label="Method" error={errors.method?.message}>
          <select
            {...register("method")}
            className="focus-ring h-11 w-full rounded-md border border-border bg-surface px-4 text-body text-foreground"
          >
            <option value="card">Credit / debit card</option>
            <option value="wallet">E-wallet</option>
          </select>
        </Field>

        {/* next to the button: the form is taller than a screen, an alert at its top went unseen */}
        {formError ? (
          <div
            role="alert"
            className="mt-4 rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-body-sm text-destructive-foreground"
          >
            <p>{formError}</p>
            {checkoutConflict ? (
              <Link href="/cart" className="mt-1 inline-block underline underline-offset-2">
                Review your cart before trying again
              </Link>
            ) : null}
          </div>
        ) : null}

        <Button type="submit" size="lg" className="mt-4 w-fit" disabled={submitting || addressesPending}>
          {submitting ? "Processing…" : `Place order — ${formatPrice(orderTotal, items[0]?.currency ?? "USD")}`}
        </Button>
      </form>

      <aside className="h-fit rounded-lg border border-border bg-surface p-5">
        <p className="eyebrow mb-3">Your order</p>
        <div className="flex flex-col gap-3">
          {items.map((artwork) => (
            <div key={artwork.id} className="flex items-center gap-3">
              <div className="relative size-14 shrink-0 overflow-hidden rounded-md bg-muted">
                <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes="56px" className="object-cover" />
              </div>
              <div className="flex-1">
                <p className="text-body-sm text-foreground">{artwork.title}</p>
                <PriceDisplay price={artwork.price} currency={artwork.currency} originalPrice={artwork.originalPrice} discountPercent={artwork.discountPercent} className="text-caption font-normal text-muted-foreground" />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4 text-body-sm text-muted-foreground">
          <div className="flex items-center justify-between">
            <span>Subtotal</span>
            <span>{formatPrice(total, items[0]?.currency ?? "USD")}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Shipping</span>
            <span>
              {postalCode?.trim()
                ? quoteLoading
                  ? "Calculating…"
                  : shippingQuote
                    ? formatPrice(shippingTotal, shippingQuote.currency)
                    : "—"
                : "Enter postal code"}
            </span>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-border pt-4 text-body font-medium text-foreground">
          <span>Total</span>
          <span>{formatPrice(orderTotal, items[0]?.currency ?? "USD")}</span>
        </div>
      </aside>
    </div>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {/* the label wraps its control, so it names it */}
      <label className="flex flex-col gap-1.5">
        <span className="text-label text-foreground">{label}</span>
        {children}
      </label>
      {error ? (
        <p role="alert" className="text-caption text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <PageContainer className="py-10">
      <h1 className="font-display text-h1 text-foreground">Checkout</h1>
      <div className="mt-8">
        <RequireRole role={["buyer", "artist", "admin"]}>
          <Suspense fallback={null}>
            <CheckoutView />
          </Suspense>
        </RequireRole>
      </div>
    </PageContainer>
  );
}
