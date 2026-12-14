import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { isAiLabelled } from "@atelier/contracts";
import { AiLabelPanel, aiLabelNotice } from "@/components/artist/AiLabelPanel";
import { ExhibitionChips } from "@/components/artist/ExhibitionChips";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Badge } from "@/components/ui/badge";
import * as React from "react";
import { cn, formatPrice } from "@/lib/utils";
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

/** How many columns show at this width (the thead's sm: and lg: cells): a colSpan above it adds empty columns that squeeze the title. */
export const columnsAt = (width: number): number => (width >= 1024 ? 6 : width >= 640 ? 5 : 3);

function useVisibleColumns() {
  return React.useSyncExternalStore(
    (change) => {
      window.addEventListener("resize", change);
      return () => window.removeEventListener("resize", change);
    },
    () => columnsAt(window.innerWidth),
    () => 6,
  );
}

function Price({ artwork }: { artwork: Artwork }) {
  return <>{isAiLabelled(artwork) ? "For viewing only" : formatPrice(artwork.price, artwork.currency)}</>;
}

function ListingRow({ artwork, exhibitions, onChanged, index }: { artwork: Artwork; exhibitions: ExhibitionRef[] | undefined; onChanged: () => void; index: number }) {
  const status = rowStatus(artwork);
  const columns = useVisibleColumns();
  const rejectedNote = artwork.verificationStatus === "rejected" && artwork.verificationNote;
  const needsDetail = Boolean(rejectedNote) || aiLabelNotice(artwork) !== null;
  return (
    <>
      {/* a new page of rows rises in with a short stagger (25 ms a row, capped at 125 ms); rows already on screen keep their key and stay still */}
      <tr
        className={cn("rise-in", !needsDetail && "border-b border-border last:border-b-0")}
        style={{ "--i": Math.min(index, 5) * 0.5 } as React.CSSProperties}
      >
        <td className="p-3 align-middle">
          <div className="relative size-10 overflow-hidden rounded-md bg-muted">
            <ArtworkImage src={artwork.imageUrl} alt="" fill sizes="40px" className="object-cover" />
          </div>
        </td>
        <td className="min-w-0 p-3 align-middle">
          <p className="truncate font-medium text-foreground" title={artwork.title}>{artwork.title}</p>
          {/* narrow screens: the hidden columns fold under the title */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 sm:hidden">
            <Badge variant={status.variant} className="whitespace-nowrap">{status.label}</Badge>
            <span className="text-caption text-muted-foreground"><Price artwork={artwork} /></span>
          </div>
          <div className="mt-1 lg:hidden"><ExhibitionChips exhibitions={exhibitions} /></div>
        </td>
        <td className="hidden p-3 align-middle sm:table-cell"><Badge variant={status.variant} className="whitespace-nowrap">{status.label}</Badge></td>
        <td className="hidden p-3 align-middle text-foreground sm:table-cell"><Price artwork={artwork} /></td>
        <td className="hidden min-w-0 p-3 align-middle lg:table-cell"><ExhibitionChips exhibitions={exhibitions} /></td>
        <td className="p-1 text-right align-middle">
          <Link
            href={`/artist/artworks/${artwork.id}/edit`}
            className="focus-ring inline-flex min-h-11 items-center rounded-md px-3 text-body-sm underline underline-offset-2 hover:text-foreground"
          >
            {artwork.verificationStatus === "rejected" ? "Fix" : "Edit"}
          </Link>
        </td>
      </tr>
      {needsDetail ? (
        <tr className="border-b border-border last:border-b-0">
          <td colSpan={columns} className="px-3 pb-3 pt-0">
            {rejectedNote ? (
              <div className="flex items-start gap-2 rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-caption text-destructive-foreground">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                <div>
                  <p className="font-medium">Rejection reason</p>
                  <p>{artwork.verificationNote}</p>
                </div>
              </div>
            ) : null}
            <AiLabelPanel artwork={artwork} onChanged={onChanged} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

/** The artist's listings as a compact table: one line per work, what is wrong with it spelled out underneath. */
export function ListingsTable({ items, exhibitionsByArtwork, onChanged }: { items: Artwork[]; exhibitionsByArtwork?: Record<string, ExhibitionRef[]>; onChanged: () => void }) {
  return (
    <div className="overflow-clip rounded-lg border border-border bg-surface">
      <table className="w-full table-fixed text-body-sm">
        <caption className="sr-only">Your listings</caption>
        <thead className="sticky top-0 z-10 bg-surface-strong">
          <tr className="border-b border-border">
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
