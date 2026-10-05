import { formatPrice } from "@/lib/utils";
import { cn } from "@/lib/utils";

interface PriceDisplayProps {
  price: number;
  currency: string;
  /** Present only while a storewide sale is live; `price` is then the sale price. */
  originalPrice?: number;
  discountPercent?: number;
  className?: string;
}

export function PriceDisplay({ price, currency, originalPrice, discountPercent, className }: PriceDisplayProps) {
  const priceText = <span className={cn("text-price font-medium text-foreground", className)}>{formatPrice(price, currency)}</span>;
  if (originalPrice === undefined || discountPercent === undefined || originalPrice <= price) return priceText;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-1">
      {priceText}
      <s className="text-body-sm text-muted-foreground line-through">{formatPrice(originalPrice, currency)}</s>
      <span className="rounded-sm bg-primary px-1.5 py-0.5 text-caption font-medium text-primary-foreground">-{discountPercent}%</span>
    </span>
  );
}
