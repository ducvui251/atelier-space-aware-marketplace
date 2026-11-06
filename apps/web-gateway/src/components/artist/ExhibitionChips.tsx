import Link from "next/link";
import type { ExhibitionRef } from "@/lib/server/artwork-exhibitions";

/**
 * The exhibitions one listing hangs in. undefined means it could not be checked (shown as a dash, never as "Not placed");
 * an empty list means it hangs nowhere. One chip fits a table cell; the rest are counted and named in the tooltip.
 */
export function ExhibitionChips({ exhibitions }: { exhibitions: ExhibitionRef[] | undefined }) {
  if (!exhibitions) return <span className="text-subdued" title="Exhibitions could not be checked">—</span>;
  if (exhibitions.length === 0) return <span className="text-subdued" title="Not in a published exhibition">Not placed</span>;
  const [first, ...rest] = exhibitions;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Link
        href={`/exhibitions/${encodeURIComponent(first.slug)}`}
        title={first.title}
        className="focus-ring min-w-0 max-w-[10rem] truncate rounded-full border border-border bg-muted px-2.5 py-0.5 text-caption text-foreground transition-colors hover:bg-surface"
      >
        {first.title}
      </Link>
      {rest.length > 0 ? (
        <span className="shrink-0 text-caption text-muted-foreground" title={rest.map((ref) => ref.title).join(", ")}>
          +{rest.length}
          <span className="sr-only"> more: {rest.map((ref) => ref.title).join(", ")}</span>
        </span>
      ) : null}
    </span>
  );
}
