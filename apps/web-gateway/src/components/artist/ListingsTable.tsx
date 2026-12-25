import Link from "next/link";
import { AlertCircle, Sparkles } from "lucide-react";
import { isAiLabelled } from "@atelier/contracts";
import { AiLabelPanel, aiLabelNotice } from "@/components/artist/AiLabelPanel";
import { ExhibitionChips } from "@/components/artist/ExhibitionChips";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import * as React from "react";
import { formatPrice } from "@/lib/utils";
import type { ExhibitionRef } from "@/lib/server/artwork-exhibitions";
import type { Artwork } from "@/types";

type BadgeVariant = "success" | "warning" | "destructive" | "neutral";

/** One status per row: the review state until the work is live, then whether it is still for sale. */
export function rowStatus(artwork: Pick<Artwork, "verificationStatus" | "availability">): { label: string; variant: BadgeVariant } {
  if (artwork.verificationStatus === "rejected") return { label: "Rejected", variant: "destructive" };
  if (artwork.verificationStatus !== "verified") return { label: "Pending review", variant: "warning" };
  if (artwork.availability === "sold") return { label: "Sold", variant: "neutral" };
  if (artwork.availability === "reserved") return { label: "Reserved", variant: "neutral" };
  return { label: "Verified", variant: "success" };
}

const th = "p-3 text-left text-caption font-normal text-subdued";

export const LISTING_ROW_HEIGHT = 84;
export const LISTING_HEADER_HEIGHT = 40;

export function listingsPerPage(height: number) {
  return Math.min(60, Math.max(1, Math.floor((height - LISTING_HEADER_HEIGHT - 2) / LISTING_ROW_HEIGHT)));
}

function Price({ artwork }: { artwork: Artwork }) {
  return <>{isAiLabelled(artwork) ? "For viewing only" : formatPrice(artwork.price, artwork.currency)}</>;
}

function ListingRow({ artwork, exhibitions, onChanged, index }: { artwork: Artwork; exhibitions: ExhibitionRef[] | undefined; onChanged: () => void; index: number }) {
  const status = rowStatus(artwork);
  const rejectedNote = artwork.verificationStatus === "rejected" ? artwork.verificationNote : undefined;
  const aiNotice = aiLabelNotice(artwork);
  const detailLabel = rejectedNote ? "Rejection reason" : aiNotice?.title;
  return (
      <tr
        className="rise-in border-b border-border last:border-b-0"
        style={{ height: LISTING_ROW_HEIGHT, "--i": Math.min(index, 5) * 0.5 } as React.CSSProperties}
      >
        <td className="px-3 py-1 align-middle">
          <div className="relative size-10 overflow-hidden rounded-md bg-muted">
            <ArtworkImage src={artwork.imageUrl} alt="" fill sizes="40px" className="object-cover" />
          </div>
        </td>
        <td className="min-w-0 px-3 py-1 align-middle">
          <div className="flex min-w-0 items-center gap-1.5">
            <p className="min-w-0 truncate font-medium text-foreground" title={artwork.title}>{artwork.title}</p>
            {detailLabel ? (
              <Sheet>
                <SheetTrigger asChild>
                  <button type="button" aria-label={`${detailLabel} for ${artwork.title}`} title={detailLabel} className="focus-ring inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground">
                    {rejectedNote ? <AlertCircle className="size-4" /> : <Sparkles className="size-4" />}
                  </button>
                </SheetTrigger>
                <SheetContent className="w-full overflow-y-auto sm:max-w-md" aria-describedby={undefined}>
                  <SheetTitle>{artwork.title}</SheetTitle>
                  {rejectedNote ? (
                    <div className="rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-caption text-destructive-foreground">
                      <p className="font-medium">Rejection reason</p>
                      <p>{rejectedNote}</p>
                    </div>
                  ) : null}
                  <AiLabelPanel artwork={artwork} onChanged={onChanged} />
                </SheetContent>
              </Sheet>
            ) : null}
          </div>
          <div className="flex min-w-0 items-center gap-1 overflow-hidden sm:hidden">
            <Badge variant={status.variant} className="whitespace-nowrap">{status.label}</Badge>
            <span className="min-w-0 truncate text-caption text-muted-foreground"><Price artwork={artwork} /></span>
          </div>
          <div className="mt-0.5 lg:hidden"><ExhibitionChips exhibitions={exhibitions} /></div>
        </td>
        <td className="hidden px-3 py-1 align-middle sm:table-cell"><Badge variant={status.variant} className="whitespace-nowrap">{status.label}</Badge></td>
        <td className="hidden px-3 py-1 align-middle text-foreground sm:table-cell"><Price artwork={artwork} /></td>
        <td className="hidden min-w-0 px-3 py-1 align-middle lg:table-cell"><ExhibitionChips exhibitions={exhibitions} /></td>
        <td className="p-1 text-right align-middle">
          <Link
            href={`/artist/artworks/${artwork.id}/edit`}
            className="focus-ring inline-flex min-h-11 items-center rounded-md px-3 text-body-sm underline underline-offset-2 hover:text-foreground"
          >
            {artwork.verificationStatus === "rejected" ? "Fix" : "Edit"}
          </Link>
        </td>
      </tr>

  );
}

/** The artist's listings as a compact table: one row per work, with listing details available on demand. */
export function ListingsTable({ items, exhibitionsByArtwork, onChanged }: { items: Artwork[]; exhibitionsByArtwork?: Record<string, ExhibitionRef[]>; onChanged: () => void }) {
  return (
    <div className="overflow-clip rounded-lg border border-border bg-surface">
      <table className="w-full table-fixed text-body-sm">
        <caption className="sr-only">Your listings</caption>
        <thead className="sticky top-0 z-10 bg-surface-strong">
          <tr className="border-b border-border" style={{ height: LISTING_HEADER_HEIGHT }}>
            <th scope="col" className={`${th} w-16`}><span className="sr-only">Image</span></th>
            <th scope="col" className={th}>Title</th>
            <th scope="col" className={`${th} hidden w-36 sm:table-cell`}>Status</th>
            <th scope="col" className={`${th} hidden w-24 sm:table-cell`}>Price</th>
            <th scope="col" className={`${th} hidden w-48 lg:table-cell`}>In exhibitions</th>
            <th scope="col" className={`${th} w-20`}><span className="sr-only">Action</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((artwork, index) => (
            <ListingRow key={artwork.id} artwork={artwork} exhibitions={exhibitionsByArtwork?.[artwork.id]} onChanged={onChanged} index={index} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
