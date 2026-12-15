"use client";

import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ShoppingBag } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { FilterSelect } from "@/components/ui/filter-select";
import { Input } from "@/components/ui/input";
import { RegionFields } from "@/components/checkout/RegionFields";
import { ShippingAddressSchema } from "@atelier/contracts";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { cn, ROUND_FIELDS, formatPrice } from "@/lib/utils";
import { useApiResource, useAuth, useCart } from "@/lib/client/hooks";
import { AddressPickerView } from "@/components/checkout/AddressPicker";
import { OrderSummary } from "@/components/checkout/OrderSummary";
import { NEW_ADDRESS, initialSelection, isSavedAlready, toCheckoutValues, type SavedAddress } from "@/lib/address-book";
import { apiFetch, ApiError } from "@/lib/client/api";
import { addressChoicePending, listState } from "@/lib/client/list-state";
import type { ShippingQuote } from "@/types";

const QUOTE_DEBOUNCE_MS = 500;
const ADDRESS_WAIT_MS = 6000;
// MoMo, bank transfer and COD are charged in VND; prices stay in USD, converted at a fixed display rate.
// How long an unpaid order is held (commerce CHECKOUT_WINDOW_MINUTES).
const PAYMENT_WINDOW_MINUTES = 13;
const USD_VND_RATE =Number(process.env.NEXT_PUBLIC_USD_VND_RATE ?? 25000);

// The same address rules the server applies, so the form says what it would.
const checkoutSchema = ShippingAddressSchema.extend({
  method: z.enum(["card", "momo", "bank_transfer", "cod"]),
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

  // Stripe's "Back" link lands here. It only pauses the checkout: the order waits under Awaiting payment (with Continue
  // checkout) until it is paid or its window ends.
  React.useEffect(() => {
    if (searchParams.get("cancelled") === "1") router.replace("/orders");
  }, [searchParams, router]);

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
  const deliverTo = !addressesPending && addresses.length > 0;
  const paymentMethod = watch("method");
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
  const shippingLabel = postalCode?.trim()
    ? quoteLoading
      ? "Calculating…"
      : shippingQuote
        ? formatPrice(shippingTotal, shippingQuote.currency)
        : "—"
    : "Enter postal code";

  const cartView = listState(cartLoading, items.length);
  if (cartView === "loading") {
    return (
      <div role="status" aria-busy="true" className="grid gap-10 lg:grid-cols-2 lg:gap-14">
        <span className="sr-only">Loading checkout</span>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
        <Skeleton className="h-80 w-full rounded-lg" />
      </div>
    );
  }
  if (cartView === "empty") {
    return (
      <>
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

  // A saved address has no visible boxes: without this the Pay button would do nothing when one breaks a rule.
  function onInvalid(invalid: FieldErrors<CheckoutFormValues>) {
    if (!usingSaved) return;
    const reasons = Object.values(invalid).map((error) => error?.message).filter(Boolean).join("; ");
    setFormError(`This saved address can't be used: ${reasons}. Correct it on your account page, or choose a new address.`);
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
    <>
      {/* The heading row sits above both columns, so the form and "Your order" start on the same line: the first address option. */}
      <div className="grid gap-y-4 lg:grid-cols-2 lg:items-start lg:gap-x-14 lg:gap-y-0">
        <div className={cn("flex flex-col gap-4 lg:col-start-1 lg:row-start-1", !deliverTo && "lg:pb-4")}>
          <h2 id="checkout-shipping" className="font-display text-h3 text-foreground">Shipping address</h2>
          {deliverTo ? <p className="eyebrow mb-1">Deliver to</p> : null}
        </div>

        <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="flex flex-col gap-10 lg:col-start-1 lg:row-start-2">
          <section aria-labelledby="checkout-shipping" className={cn("flex flex-col gap-4", ROUND_FIELDS)}>
            {addressesPending ? <AddressChoiceSkeleton /> : <AddressPickerView addresses={addresses} selected={selected ?? NEW_ADDRESS} onSelect={choose} />}
            {addressesPending || usingSaved ? null : (
              <>
                <Field label="Full name" error={errors.fullName?.message}>
                  <Input {...register("fullName")} className={cn(errors.fullName && "border-destructive")} />
                </Field>
                <Field label="Phone number" error={errors.phone?.message}>
                  <Input {...register("phone")} className={cn(errors.phone && "border-destructive")} />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <RegionFields
                    country={country}
                    state={watch("state") ?? ""}
                    city={watch("city")}
                    errors={{ country: errors.country?.message, state: errors.state?.message, city: errors.city?.message }}
                    onChange={(key, value) => setValue(key, value, { shouldValidate: Boolean(value) })}
                    className="h-11"
                  />
                  <Field label="Postal code" error={errors.postalCode?.message}>
                    <Input {...register("postalCode")} className={cn(errors.postalCode && "border-destructive")} />
                  </Field>
                </div>
                <Field label="Address" error={errors.address?.message}>
                  <Input {...register("address")} className={cn(errors.address && "border-destructive")} />
                </Field>
                {currentUser?.role === "buyer" ? (
                  <label className="flex items-center gap-2 text-body-sm text-foreground">
                    <input type="checkbox" checked={saveNew} onChange={(event) => setSaveNew(event.target.checked)} className="size-4" />
                    Save this address to my account
                  </label>
                ) : null}
              </>
            )}
          </section>

          <section aria-labelledby="checkout-payment" className="flex flex-col gap-4 border-t border-border pt-8">
            <h2 id="checkout-payment" className="font-display text-h3 text-foreground">Payment</h2>
            <input type="hidden" {...register("method")} />
            {/* A native <select>'s open list can't be rounded, so the rounded FilterSelect stands in for it. */}
            <div className="[&_button]:w-full">
              <FilterSelect
                label="Method"
                value={paymentMethod}
                onChange={(method) => setValue("method", method)}
                options={[
                  { value: "card", label: "International card (Stripe)" },
                  { value: "bank_transfer", label: "Bank transfer (QR)" },
                  { value: "cod", label: "Cash on delivery (COD)" },
                ]}
              />
            </div>
            {paymentMethod !== "card" && (items[0]?.currency ?? "USD") === "USD" ? (
              <p className="text-body-sm text-muted-foreground">
                Charged in VND: about {new Intl.NumberFormat("vi-VN").format(Math.ceil(orderTotal * USD_VND_RATE))} ₫ (1 USD = {new Intl.NumberFormat("vi-VN").format(USD_VND_RATE)} ₫, estimate).
                {paymentMethod === "cod" ? " You pay the courier when the order arrives." : ""}
              </p>
            ) : null}
            {paymentMethod === "bank_transfer" ? (
              <p role="note" className="text-body-sm text-foreground">
                Please pay within {PAYMENT_WINDOW_MINUTES} minutes. After that the order is cancelled and the artwork is released; do not transfer after the deadline.
              </p>
            ) : null}
          </section>

          {/* next to the button: the form is taller than a screen, an alert at its top went unseen */}
          <div className="flex flex-col gap-4">
            {formError ? (
              <div
                role="alert"
                className="rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-body-sm text-destructive-foreground"
              >
                <p>{formError}</p>
                {checkoutConflict ? (
                  <Link href="/cart" className="mt-1 inline-block underline underline-offset-2">
                    Review your cart before trying again
                  </Link>
                ) : null}
              </div>
            ) : null}

            <Button type="submit" size="lg" className="w-full sm:w-fit" disabled={submitting || addressesPending}>
              {submitting ? "Processing…" : `Place order — ${formatPrice(orderTotal, items[0]?.currency ?? "USD")}`}
            </Button>
          </div>
        </form>

        <OrderSummary items={items} shippingLabel={shippingLabel} orderTotal={orderTotal} />
      </div>
    </>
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
