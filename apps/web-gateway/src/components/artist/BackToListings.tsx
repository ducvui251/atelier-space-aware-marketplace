import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** The way back from the listing form: the same link the analytics page offers, so leaving never needs the sidebar. */
export function BackToListings() {
  return (
    <Link href="/artist" className="focus-ring inline-flex min-h-11 items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden />
      Back to listings
    </Link>
  );
}
