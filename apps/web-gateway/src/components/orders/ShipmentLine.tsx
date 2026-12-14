import { Badge } from "@/components/ui/badge";
import type { Order, Shipment } from "@/types";

/**
 * The shipping line of a buyer's order: "Preparing" while the artist has not shipped yet, then the carrier and the
 * tracking id as plain text. There is no tracking panel; what the buyer does next (Mark as received, return) is OrderCompletion.
 */
export function ShipmentLine({ status, shipment }: { status: Order["status"]; shipment: Shipment | null | undefined }) {
  if (shipment?.trackingNumber) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-border bg-muted/40 px-3 py-2 text-caption text-muted-foreground">
        <span>
          <span className="font-medium text-foreground">{shipment.carrier}</span> · {shipment.trackingNumber}
        </span>
        {shipment.trackingUrl ? (
          <a href={shipment.trackingUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
            Track shipment
          </a>
        ) : null}
      </div>
    );
  }
  if (status === "paid") {
    return (
      <div className="mt-3 flex items-center gap-2 max-sm:flex-col max-sm:items-start rounded-md border border-border bg-muted/40 px-3 py-2 text-caption text-muted-foreground">
        <Badge variant="outline">Preparing</Badge>
        <span>The artist is getting your order ready. The tracking id appears here once it ships.</span>
      </div>
    );
  }
  return null;
}
