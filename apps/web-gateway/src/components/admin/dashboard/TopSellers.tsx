"use client";

import * as React from "react";
import Link from "next/link";
import type { AdminStats } from "@atelier/contracts";
import { cn, formatPrice } from "@/lib/utils";

type Sellers = NonNullable<AdminStats["topSellers"]>;
type Mode = "artists" | "artworks";

/** The ranked rows: artists by revenue, artworks by orders. Bars are relative to the best row shown. */
export function TopSellersList({ mode, data }: { mode: Mode; data: Sellers }) {
  const rows =
    mode === "artists"
      ? data.artists.map((row) => ({ key: row.artistId, name: row.name, sub: null as string | null, revenue: row.revenue, orders: row.orders }))
      : data.artworks.map((row) => ({ key: row.artworkId, name: row.title, sub: `by ${row.artistName}`, revenue: row.revenue, orders: row.orders }));
  if (rows.length === 0) return <p className="mt-4 text-body-sm text-muted-foreground">No sales in the last 30 days.</p>;
  const best = Math.max(...rows.map((row) => row.revenue), 1);
  return (
    <ol className="mt-2 flex min-h-0 flex-1 flex-col justify-evenly gap-2.5">
      {rows.map((row, i) => (
        <li key={row.key} className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-3">
          <span className="text-caption tabular-nums text-muted-foreground">{i + 1}</span>
          <div className="min-w-0">
            <p className="truncate text-body-sm text-foreground" title={row.name}>{row.name}</p>
            {row.sub ? <p className="truncate text-caption text-muted-foreground">{row.sub}</p> : null}
            <div className="mt-1 h-1.5 rounded-full bg-muted">
              <div className="chart-bar h-1.5 rounded-full" style={{ width: `${(row.revenue / best) * 100}%` }} />
            </div>
          </div>
          <div className="text-right">
            <p className="text-body-sm font-medium tabular-nums text-foreground">{formatPrice(row.revenue, data.currency)}</p>
            <p className="text-caption text-muted-foreground">{`${row.orders} order${row.orders === 1 ? "" : "s"}`}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function TopSellers({ data, index = 0 }: { data: AdminStats["topSellers"]; index?: number }) {
  const [mode, setMode] = React.useState<Mode>("artists");
  return (
    <div style={{ "--i": index } as React.CSSProperties} className="rise-in flex h-full min-h-0 flex-col rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-caption font-medium text-foreground">Top sellers <span className="font-normal text-muted-foreground">· 30 days</span></p>
        <div className="flex gap-1">
          {([["artists", "Artists"], ["artworks", "Artworks"]] as const).map(([option, label]) => (
            <button
              key={option}
              type="button"
              aria-pressed={mode === option}
              onClick={() => setMode(option)}
              className={cn("focus-ring min-h-11 rounded-md px-3 text-caption transition-colors lg:min-h-9", mode === option ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {data ? (
        <>
          <TopSellersList mode={mode} data={data} />
          <Link href="/admin/orders?status=paid" className="focus-ring mt-2 inline-flex min-h-11 items-center rounded text-caption text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
            View paid orders
          </Link>
        </>
      ) : (
        <p className="mt-4 text-body-sm text-muted-foreground">Couldn&apos;t load top sellers.</p>
      )}
    </div>
  );
}
