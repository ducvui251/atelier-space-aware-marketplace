import Link from "next/link";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import type { AdminStats } from "@atelier/contracts";
import { waitingLabel } from "@/lib/admin-dashboard";

type Queues = NonNullable<AdminStats["queues"]>;

const ROWS = [
  { key: "artworks", noun: ["artwork", "artworks"], suffix: "awaiting review", href: "/admin/artworks/pending", action: "Review" },
  { key: "complaints", noun: ["complaint", "complaints"], suffix: "open", href: "/admin/complaints", action: "Resolve" },
  { key: "artists", noun: ["artist application", "artist applications"], suffix: "awaiting review", href: "/admin/artists/pending", action: "Review" },
] as const;

function waitingSince(oldestAt: string | null): number {
  const time = oldestAt ? Date.parse(oldestAt) : NaN;
  return Number.isNaN(time) ? Infinity : time;
}

/** Work waiting for an admin, the longest-waiting first; queues that are empty sink to the bottom as "all clear". */
export function AttentionQueue({ queues, now, index = 0 }: { queues: Queues; now: Date; index?: number }) {
  const rows = ROWS.map((row) => ({ ...row, ...queues[row.key] }));
  const busy = rows.filter((row) => row.pending > 0).sort((a, b) => waitingSince(a.oldestAt) - waitingSince(b.oldestAt));
  const clear = rows.filter((row) => row.pending === 0);
  return (
    <div style={{ "--i": index } as React.CSSProperties} className="rise-in flex h-full min-h-0 flex-col rounded-lg border border-border bg-surface p-4">
      <p className="text-caption font-medium text-foreground">Needs your attention <span className="font-normal text-muted-foreground">· longest waiting first</span></p>
      <ul className="mt-2 flex min-h-0 flex-1 flex-col justify-evenly">
        {busy.map((row) => {
          const label = waitingLabel(row.oldestAt, now);
          return (
            <li key={row.key} className="flex items-center gap-3 border-t border-border py-1.5 first:border-t-0">
              <AlertCircle aria-hidden className="size-4 shrink-0 text-warning" />
              <div className="min-w-0 flex-1">
                <p className="text-body-sm text-foreground">
                  <strong className="font-medium">{`${row.pending} ${row.noun[row.pending === 1 ? 0 : 1]}`}</strong> {row.suffix}
                </p>
                {label ? <p className="text-caption text-muted-foreground">{`oldest ${label}`}</p> : null}
              </div>
              <Link href={row.href} aria-label={`${row.action} ${row.noun[1]}`} className="focus-ring inline-flex min-h-11 items-center rounded-md border border-border-strong px-3 lg:min-h-9 text-caption text-foreground transition-colors hover:bg-muted">
                {row.action}
              </Link>
            </li>
          );
        })}
        {clear.map((row) => (
          <li key={row.key} className="flex items-center gap-3 border-t border-border py-1.5 text-muted-foreground first:border-t-0">
            <CheckCircle2 aria-hidden className="size-4 shrink-0" />
            <p className="min-w-0 flex-1 text-body-sm">{`0 ${row.noun[1]}`}</p>
            <span className="text-caption">all clear</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
