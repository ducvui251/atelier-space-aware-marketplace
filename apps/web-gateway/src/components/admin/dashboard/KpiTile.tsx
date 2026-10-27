import Link from "next/link";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DeltaView } from "@/lib/admin-dashboard";
import { Sparkline } from "./Sparkline";

const ARROW = { up: TrendingUp, down: TrendingDown, flat: Minus };
const SPOKEN = { up: "Up ", down: "Down ", flat: "No change" };

/** One headline figure with its change against the previous period and a sparkline. The colour on the arrow is decoration; the arrow shape and the words carry the meaning. */
export function KpiTile({
  label,
  value,
  delta,
  spark,
  note,
  href,
  index = 0,
}: {
  label: string;
  value: React.ReactNode;
  delta: DeltaView | null;
  spark: number[];
  note?: string;
  href?: string;
  index?: number;
}) {
  const Arrow = delta ? ARROW[delta.arrow] : null;
  const content = (
    <div className="h-full rounded-lg border border-border bg-surface p-5">
      <p className="text-caption text-muted-foreground">{label}</p>
      <p className="mt-2 font-display text-h2 tabular-nums text-foreground">{value}</p>
      {delta && Arrow ? (
        <p className="mt-1 flex items-center gap-1.5 text-caption text-muted-foreground">
          <Arrow aria-hidden className={cn("size-3.5 shrink-0", delta.good === true && "text-success", delta.good === false && "text-destructive")} />
          <span className="sr-only">{SPOKEN[delta.arrow]}</span>
          <span className="tabular-nums text-foreground">{delta.text}</span>
          <span>vs previous 30 days</span>
        </p>
      ) : null}
      {note ? <p className="mt-1 text-caption text-muted-foreground">{note}</p> : null}
      <Sparkline values={spark} />
    </div>
  );
  const style = { "--i": index } as React.CSSProperties;
  return href ? (
    <Link href={href} style={style} className="rise-in focus-ring block h-full rounded-lg transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-0.5 active:scale-[0.99]">
      {content}
    </Link>
  ) : (
    <div style={style} className="rise-in h-full">{content}</div>
  );
}
