"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import { usePortalContainer } from "@/components/ui/portal-container";
import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AlertTriangle, Package, X } from "lucide-react";
import type { Artist, Order, Shipment } from "@atelier/contracts";
import { AdminFitPage, AdminListHeader, AdminScroll, LIST_PANEL } from "@/components/admin/AdminFit";
import { RequireRole } from "@/components/auth/RequireRole";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { formatPrice } from "@/lib/utils";
import { useApiResource } from "@/lib/client/hooks";
import type { Artwork } from "@/types";
import { FilterSelect } from "@/components/ui/filter-select";
import { SearchInput } from "@/components/discovery/SearchInput";
import { OrderActions } from "@/components/admin/OrderActions";
import { Pagination } from "@/components/ui/pagination";
import { DateRangeFilter, DateRangeNote, dayRangeInstants, useDateRange } from "@/components/ui/date-range-filter";

type AdminOrder = Order & { shipment: Shipment | null };

const STATUS_OPTIONS = ["all", "pending", "confirmed", "paid", "shipped", "completed", "cancelled"] as const;
const PAGE_SIZE = 25;

function statusVariant(status: Order["status"]): "outline" | "warning" | "success" | "destructive" | "accent" {
  if (status === "cancelled") return "destructive";
  if (status === "shipped") return "accent";
  if (status === "completed") return "success";
  if (status === "pending" || status === "confirmed") return "warning";
  return "outline";
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-caption font-medium text-muted-foreground">{label}</p>
      <div className="mt-0.5 text-body-sm text-foreground">{children}</div>
    </div>
  );
}

function OrderDetailModal({
  order,
  artwork,
  open,
  onOpenChange,
  onChanged,
}: {
  order: AdminOrder | null;
  artwork: Artwork | null | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** An order action went through: `removed` closes the popup, `updated` keeps it for the next step. */
  onChanged: (outcome: "updated" | "removed") => void;
}) {
  const { data: artist } = useApiResource<Artist>(artwork?.artistId ? `/api/artists/${encodeURIComponent(artwork.artistId)}` : null);
  const portalContainer = usePortalContainer(); // dialogs open inside the themed workspace
  if (!order) return null;
  const address = order.shippingAddress;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal container={portalContainer}>
        <DialogPrimitive.Overlay className="modal-overlay fixed inset-0 z-50 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[min(94vw,680px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface p-6 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0">
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>

          <div className="flex items-start gap-4 pr-8">
            <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
              <ArtworkImage src={artwork?.imageUrl ?? ""} alt={artwork?.title ?? ""} fill sizes="64px" className="object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="truncate text-h3 font-medium text-foreground">
                {artwork?.title ?? order.artworkId}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-0.5 text-caption text-muted-foreground">
                Order {order.id} · {new Date(order.createdAt).toLocaleString("en-US")}
              </DialogPrimitive.Description>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-body-sm font-medium text-foreground">{formatPrice(order.totalAmount, order.currency)}</span>
                <Badge variant={statusVariant(order.status)} className="capitalize">
                  {order.status}
                </Badge>
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-5 border-t border-border pt-5 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-muted/30 p-4">
              <p className="eyebrow">Buyer</p>
              <div className="mt-3 flex flex-col gap-3">
                <Field label="Name">{address.fullName}</Field>
                <Field label="Shipping address">
                  {address.address}, {address.city}
                  {address.state ? `, ${address.state}` : ""} {address.postalCode ?? ""}
                  <br />
                  {address.country ?? ""}
                </Field>
                <Field label="Phone">{address.phone || "—"}</Field>
                <Field label="Buyer ID">
                  <span className="font-mono text-caption">{order.buyerId}</span>
                </Field>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-muted/30 p-4">
              <p className="eyebrow">Seller</p>
              <div className="mt-3 flex flex-col gap-3">
                <Field label="Artist">
                  {artist ? (
                    <Link href={`/admin/artists?status=${artist.verificationStatus}`} className="underline underline-offset-2 hover:text-primary">
                      {artist.displayName}
                    </Link>
                  ) : (
                    artwork?.artist ?? "—"
                  )}
                </Field>
                <Field label="Location">{artist ? `${artist.location}${artist.nationality ? ` · ${artist.nationality}` : ""}` : "—"}</Field>
                <Field label="Verification">
                  {artist ? (
                    <Badge variant={artist.verificationStatus === "verified" ? "success" : artist.verificationStatus === "rejected" ? "destructive" : "warning"} className="capitalize">
                      {artist.verificationStatus}
                    </Badge>
                  ) : (
                    "—"
                  )}
                </Field>
                <Field label="Artist ID">
                  <span className="font-mono text-caption">{artwork?.artistId ?? "—"}</span>
                </Field>
              </div>
            </div>
          </div>

          <div className="mt-5 rounded-lg border border-border bg-muted/30 p-4">
            <p className="eyebrow">Shipment</p>
            {order.shipment ? (
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:gap-6">
                <Field label="Carrier">{order.shipment.carrier ?? "Not yet assigned"}</Field>
                <Field label="Tracking number">{order.shipment.trackingNumber ?? "—"}</Field>
                <Field label="Status">
                  <Badge variant="outline" className="w-fit capitalize">
                    {order.shipment.status.replace("_", " ")}
                  </Badge>
                </Field>
                <div className="flex items-end gap-3">
                  {order.shipment.trackingUrl ? (
                    <a href={order.shipment.trackingUrl} target="_blank" rel="noreferrer" className="text-body-sm underline underline-offset-2 hover:text-primary">
                      Track shipment
                    </a>
                  ) : null}
                  {order.shipment.labelUrl ? (
                    <a href={order.shipment.labelUrl} target="_blank" rel="noreferrer" className="text-body-sm underline underline-offset-2 hover:text-primary">
                      Print label
                    </a>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="mt-2 text-body-sm text-muted-foreground">Not shipped yet.</p>
            )}
          </div>
          <div className="mt-5 border-t border-border pt-5">
            <p className="eyebrow mb-3">Manage order</p>
            <OrderActions key={`${order.id}-${order.status}`} order={order} onChanged={onChanged} />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** One compact line (about 56 px) per order; everything else is in the popup. */
function OrderRow({ order, onOpen }: { order: AdminOrder; onOpen: (order: AdminOrder, artwork: Artwork | null) => void }) {
  const { data: artwork } = useApiResource<Artwork>(`/api/artworks/${encodeURIComponent(order.artworkId)}`);
  const address = order.shippingAddress;

  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(order, artwork)}
        className="focus-ring grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-2.5 text-left transition-colors hover:bg-muted/40 md:grid-cols-[44px_minmax(0,2.4fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(76px,.9fr)_minmax(72px,.9fr)_110px] md:gap-4"
      >
        <div className="relative size-10 overflow-hidden rounded bg-muted">
          <ArtworkImage src={artwork?.imageUrl ?? ""} alt={artwork?.title ?? ""} fill sizes="40px" className="object-cover" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-body-sm font-medium text-foreground">{artwork?.title ?? order.artworkId}</p>
          <p className="truncate text-caption text-muted-foreground">
            Order {order.id.slice(0, 8)}<span className="md:hidden"> · {new Date(order.createdAt).toLocaleDateString("en-US")}</span>
          </p>
        </div>
        <p className="hidden truncate text-body-sm text-foreground md:block" title="Buyer">{address.fullName}</p>
        <p className="hidden truncate text-body-sm text-muted-foreground md:block" title="Seller">{artwork?.artist ?? "—"}</p>
        <p className="hidden truncate text-body-sm text-muted-foreground md:block">{new Date(order.createdAt).toLocaleDateString("en-US")}</p>
        <span className="text-right text-body-sm font-medium text-foreground">{formatPrice(order.totalAmount, order.currency)}</span>
        <Badge variant={statusVariant(order.status)} className="hidden justify-center capitalize md:inline-flex">
          {order.status}
        </Badge>
      </button>
    </li>
  );
}

function isStatusOption(value: string | null): value is (typeof STATUS_OPTIONS)[number] {
  return value !== null && (STATUS_OPTIONS as readonly string[]).includes(value);
}

function AdminOrdersView() {
  const searchParams = useSearchParams();
  const initialStatus = isStatusOption(searchParams.get("status")) ? (searchParams.get("status") as (typeof STATUS_OPTIONS)[number]) : "all";
  const [status, setStatus] = React.useState<(typeof STATUS_OPTIONS)[number]>(initialStatus);
  const [page, setPage] = React.useState(1);
  const [selected, setSelected] = React.useState<{ order: AdminOrder; artwork: Artwork | null } | null>(null);
  const range = useDateRange();
  const { from, to } = range;
  React.useEffect(() => setPage(1), [from, to]); // a new range starts at page 1
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  React.useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const query = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
  if (status !== "all") query.set("status", status);
  if (search) query.set("q", search);
  const instants = dayRangeInstants({ from, to });
  if (instants.from) query.set("from", instants.from);
  if (instants.to) query.set("to", instants.to);

  const { data, loading, error, refresh } = useApiResource<{ items: AdminOrder[]; total: number }>(`/api/admin/orders?${query.toString()}`);
  const orders = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function changeStatus(next: (typeof STATUS_OPTIONS)[number]) {
    setStatus(next);
    setPage(1);
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <AdminPageTitle>Orders</AdminPageTitle>
          <p className="text-body-sm text-muted-foreground">{total} order{total === 1 ? "" : "s"}{status !== "all" ? ` · ${status}` : ""}{search ? ` · matching “${search}”` : ""} · select an order to manage it</p>
        </div>
        <div className="flex flex-wrap items-end justify-end gap-3">
          <div className="flex w-64 flex-col gap-1.5">
            <span className="eyebrow">Search</span>
            <SearchInput id="admin-order-search" placeholder="Order id, buyer or artwork…" ariaLabel="Search orders by id, buyer or artwork" defaultValue={searchInput} onChange={setSearchInput} />
          </div>
          <DateRangeFilter {...range} />
          <FilterSelect
            capitalize
            label="Status"
            eyebrow
            value={status}
            options={STATUS_OPTIONS.map((option) => ({ value: option, label: option === "all" ? "All statuses" : option }))}
            onChange={changeStatus}
          />
        </div>
      </div>
      <DateRangeNote from={from} to={to} count={total} />

      <AdminScroll resetKey={page} className={`mt-4 ${LIST_PANEL}`}>
        {loading ? (
          <div className="flex flex-col gap-1.5">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-md" />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={AlertTriangle}
            title="Couldn't load orders"
            description={error}
            action={
              <Button variant="outline" onClick={refresh}>
                Retry
              </Button>
            }
          />
        ) : orders.length === 0 ? (
          <EmptyState icon={Package} title={search ? "No orders match this search" : from || to ? "No orders in this date range" : "No orders"} description={search ? "Try an order id, a buyer's name or an artwork title." : from || to ? "Try a wider date range, or clear the dates." : "Orders placed across the platform will show up here."} />
        ) : (
          <>
            <AdminListHeader className="md:grid md:grid-cols-[44px_minmax(0,2.4fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(76px,.9fr)_minmax(72px,.9fr)_110px]" labels={[[""], ["Order"], ["Buyer"], ["Seller"], ["Date"], ["Total", "right"], ["Status"]]} />
            <ul>
              {orders.map((order) => (
                <OrderRow key={order.id} order={order} onOpen={(o, artwork) => setSelected({ order: o, artwork })} />
              ))}
            </ul>
          </>
        )}
      </AdminScroll>

      {!loading && !error && totalPages > 1 ? (
        <div className="mt-3 shrink-0">
          <p className="mb-2 text-center text-caption text-muted-foreground">
            Showing {(page - 1) * PAGE_SIZE + 1}–{(page - 1) * PAGE_SIZE + orders.length} of {total}
          </p>
          <Pagination currentPage={page} totalPages={totalPages} label="Order pages" onPageChange={setPage} />
        </div>
      ) : null}

      <OrderDetailModal
        order={selected ? orders.find((order) => order.id === selected.order.id) ?? selected.order : null}
        artwork={selected?.artwork}
        open={selected !== null}
        onOpenChange={(open) => { if (!open) setSelected(null); }}
        onChanged={(outcome) => {
          if (outcome === "removed") setSelected(null);
          refresh();
        }}
      />
    </>
  );
}

export default function AdminOrdersPage() {
  return (
    <AdminFitPage>
      <RequireRole role="admin">
        <Suspense fallback={null}>
          <AdminOrdersView />
        </Suspense>
      </RequireRole>
    </AdminFitPage>
  );
}
