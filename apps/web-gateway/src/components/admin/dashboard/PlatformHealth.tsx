import Link from "next/link";
import { CheckCircle2, Clock, XCircle } from "lucide-react";

type Counts = Record<string, number>;

const n = (counts: Counts, key: string) => counts[key] ?? 0;
const thousands = (count: number) => count.toLocaleString("en-US");

/** Artwork verification as one stacked bar. The approval rate is among reviewed work (pending is waiting, not a verdict). */
function VerificationBar({ counts }: { counts: Counts }) {
  const [verified, pending, rejected] = [n(counts, "verified"), n(counts, "pending"), n(counts, "rejected")];
  const reviewed = verified + rejected;
  const legend = [
    { status: "verified", count: verified, Icon: CheckCircle2 },
    { status: "pending", count: pending, Icon: Clock },
    { status: "rejected", count: rejected, Icon: XCircle },
  ];
  return (
    <div>
      <p className="text-caption text-muted-foreground">
        Artwork verification{reviewed > 0 ? <span className="text-foreground">{` · ${((verified / reviewed) * 100).toFixed(1)}% approved`}</span> : null}
      </p>
      <div role="img" aria-label={`Artwork verification: ${verified} verified, ${pending} pending, ${rejected} rejected`} className="mt-2 flex h-2.5 gap-0.5">
        {verified > 0 ? <span className="rounded-l-sm bg-success-foreground" style={{ flex: verified }} /> : null}
        {pending > 0 ? <span className="bg-warning" style={{ flex: pending, minWidth: 6 }} /> : null}
        {rejected > 0 ? <span className="rounded-r-sm bg-destructive-foreground" style={{ flex: rejected, minWidth: 6 }} /> : null}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {legend.map(({ status, count, Icon }) => (
          <li key={status}>
            <Link href={`/admin/artworks?status=${status}`} className="focus-ring inline-flex min-h-11 items-center gap-1 rounded text-caption lg:min-h-9 text-muted-foreground hover:text-foreground">
              <Icon aria-hidden className="size-3.5" />
              {`${thousands(count)} ${status}`}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const RADIUS = 24;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const DONUT = [
  { status: "open", stroke: "stroke-warning-foreground" },
  { status: "resolved", stroke: "stroke-success-foreground" },
  { status: "rejected", stroke: "stroke-destructive-foreground" },
] as const;

function ComplaintDonut({ counts }: { counts: Counts }) {
  const total = DONUT.reduce((sum, { status }) => sum + n(counts, status), 0);
  let offset = 0;
  return (
    <div className="flex items-center gap-4">
      <svg
        width="64"
        height="64"
        viewBox="0 0 64 64"
        role="img"
        aria-label={`Complaints: ${n(counts, "open")} open, ${n(counts, "resolved")} resolved, ${n(counts, "rejected")} rejected`}
      >
        <circle cx="32" cy="32" r={RADIUS} fill="none" strokeWidth="8" className="stroke-border" />
        {DONUT.map(({ status, stroke }) => {
          const length = total > 0 ? (n(counts, status) / total) * CIRCUMFERENCE : 0;
          if (length === 0) return null;
          const circle = (
            <circle
              key={status}
              cx="32"
              cy="32"
              r={RADIUS}
              fill="none"
              strokeWidth="8"
              className={stroke}
              strokeDasharray={`${length} ${CIRCUMFERENCE - length}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 32 32)"
            />
          );
          offset += length;
          return circle;
        })}
        <text x="32" y="37" textAnchor="middle" className="fill-foreground text-sm font-medium">{total}</text>
      </svg>
      <div>
        <p className="text-caption text-muted-foreground">Complaints</p>
        <ul className="mt-1 flex flex-wrap gap-x-4">
          {DONUT.map(({ status }) => (
            <li key={status}>
              <Link href={`/admin/complaints?status=${status}`} className="focus-ring inline-flex min-h-11 items-center rounded text-caption text-muted-foreground hover:text-foreground lg:min-h-9">
                {`${n(counts, status)} ${status}`}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function PlatformHealth({ verification, complaints, index = 0 }: { verification: { artists: Counts; artworks: Counts }; complaints: Counts; index?: number }) {
  return (
    <div style={{ "--i": index } as React.CSSProperties} className="rise-in flex h-full min-h-0 flex-col rounded-lg border border-border bg-surface p-4">
      <p className="text-caption font-medium text-foreground">Platform health</p>
      <div className="mt-2 flex min-h-0 flex-1 flex-col justify-between gap-3">
        <VerificationBar counts={verification.artworks} />
        <ComplaintDonut counts={complaints} />
        <Link href="/admin/artists?status=verified" className="focus-ring inline-flex min-h-11 w-fit items-center rounded text-caption text-muted-foreground hover:text-foreground lg:min-h-9">
          {`Artists verified ${n(verification.artists, "verified")}`}
        </Link>
      </div>
    </div>
  );
}
