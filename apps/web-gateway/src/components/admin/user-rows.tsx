import { Badge } from "@/components/ui/badge";
import { formatPrice } from "@/lib/utils";

/** One row of /api/admin/users. `id` is the internal account id (what the detail page and the actions address). */
export type AdminUserRow = {
  id: string;
  authUserId: string;
  fullName: string;
  email: string;
  role: "buyer" | "artist";
  createdAt: string;
  suspendedAt?: string;
  /** A suspended artist wrote to the admin during this suspension. */
  reportedAt?: string;
  /** `suspended` wins over everything; else `active` (customers) or the artist's verification status. */
  status: string;
  orderCount?: number;
  totalSpent?: number;
  artistId?: string;
  verificationStatus?: string;
  artworkCount?: number;
};

export function userStatusVariant(status: string): "success" | "warning" | "destructive" | "neutral" {
  if (status === "suspended" || status === "rejected") return "destructive";
  if (status === "pending") return "warning";
  if (status === "verified" || status === "active") return "success";
  return "neutral";
}

/** Postgres timestamps arrive as `2026-09-16 07:22:27.5+00`; make them parseable everywhere. */
export function parseDbTime(value: string): Date {
  return new Date(value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
}

export const joinedOn = (value: string) => parseDbTime(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** The one number that matters in a list row: purchases for a customer, work on the site for an artist. */
export function userKeyFigure(user: AdminUserRow): string {
  if (user.role === "artist") return plural(user.artworkCount ?? 0, "artwork");
  return `${plural(user.orderCount ?? 0, "order")} · ${formatPrice(user.totalSpent ?? 0, "USD")}`;
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
}

export function UserRowCard({ user, onSelect }: { user: AdminUserRow; onSelect: (user: AdminUserRow) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(user)}
      className="focus-ring flex w-full flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-4 text-left transition-colors hover:border-border-strong hover:bg-muted/40"
    >
      <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-body-sm font-medium text-muted-foreground" aria-hidden>
        {initials(user.fullName)}
      </div>
      <div className="min-w-[180px] flex-1">
        <p className="truncate text-body-sm font-medium text-foreground">{user.fullName}</p>
        <p className="truncate text-caption text-muted-foreground">{user.email}</p>
      </div>
      <p className="hidden min-w-[130px] text-caption text-muted-foreground sm:block">Joined {joinedOn(user.createdAt)}</p>
      <p className="min-w-[120px] text-body-sm text-foreground">{userKeyFigure(user)}</p>
      <div className="flex items-center gap-2">
        {user.suspendedAt && user.reportedAt ? <Badge variant="warning">Reported</Badge> : null}
        <Badge variant={userStatusVariant(user.status)} className="capitalize">
          {user.status}
        </Badge>
      </div>
    </button>
  );
}
