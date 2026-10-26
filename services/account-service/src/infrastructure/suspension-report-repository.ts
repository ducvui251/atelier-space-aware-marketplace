import { query, transaction, type PoolClient } from "@atelier/persistence";
import type { SuspensionReport, SuspensionReportStatus } from "@atelier/contracts";

export const REPORT_COOLDOWN_HOURS = 24;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Postgres timestamps arrive as `2026-09-16 07:22:27.5+00`; make them parseable everywhere. */
function parseDbTime(value: string): Date {
  return new Date(value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
}

/** When the next report is allowed (ISO instant), or null if one can be filed now. */
export function nextReportAt(lastReportedAt: string | null, now: Date): string | null {
  if (!lastReportedAt) return null;
  const next = parseDbTime(lastReportedAt).getTime() + REPORT_COOLDOWN_HOURS * 3600_000;
  return next > now.getTime() ? new Date(next).toISOString() : null;
}

type ReportRow = { id: string; message: string; created_at: string };
const toReport = (row: ReportRow): SuspensionReport => ({ id: row.id, message: row.message, createdAt: row.created_at });

export type ReportError = "NOT_FOUND" | "NOT_SUSPENDED" | "NOT_ARTIST" | "TOO_SOON";

type Account = { id: string; role: string; suspended_at: string | null };
const accountSql = `select id::text, role, suspended_at::text from account.users where auth_user_id = $1::uuid`;

/** Files a report for the caller. Locks the user row so two simultaneous requests cannot both pass the 24 h check. */
export async function fileSuspensionReport(authUserId: string, message: string): Promise<{ report: SuspensionReport; userId: string } | { error: ReportError; nextReportAt?: string }> {
  return transaction(async (client: PoolClient) => {
    const rows = await query<Account>(`${accountSql} for update`, [authUserId], client);
    const account = rows[0];
    if (!account) return { error: "NOT_FOUND" as const };
    if (account.role !== "artist") return { error: "NOT_ARTIST" as const };
    if (!account.suspended_at) return { error: "NOT_SUSPENDED" as const };
    const last = await query<{ created_at: string }>(`select created_at::text from account.suspension_reports where user_id = $1::uuid order by created_at desc limit 1`, [account.id], client);
    const wait = nextReportAt(last[0]?.created_at ?? null, new Date());
    if (wait) return { error: "TOO_SOON" as const, nextReportAt: wait };
    const inserted = await query<ReportRow>(
      `insert into account.suspension_reports (user_id, message) values ($1::uuid, $2) returning id::text, message, created_at::text`,
      [account.id, message],
      client,
    );
    return { report: toReport(inserted[0]!), userId: account.id };
  });
}

export async function getReportStatus(authUserId: string): Promise<SuspensionReportStatus | null> {
  const rows = await query<Account>(accountSql, [authUserId]);
  const account = rows[0];
  if (!account) return null;
  if (account.role !== "artist" || !account.suspended_at) return { eligible: false, nextReportAt: null };
  const last = await query<{ created_at: string }>(`select created_at::text from account.suspension_reports where user_id = $1::uuid order by created_at desc limit 1`, [account.id]);
  const wait = nextReportAt(last[0]?.created_at ?? null, new Date());
  return { eligible: wait === null, nextReportAt: wait };
}

/** Newest first. The admin sees every report the account ever filed; the current suspension is told apart by time. */
export async function listSuspensionReports(userId: string): Promise<SuspensionReport[]> {
  if (!UUID.test(userId)) return [];
  const rows = await query<ReportRow>(`select id::text, message, created_at::text from account.suspension_reports where user_id = $1::uuid order by created_at desc, id desc`, [userId]);
  return rows.map(toReport);
}
