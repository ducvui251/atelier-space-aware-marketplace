import { query, transaction, type PoolClient } from "@atelier/persistence";
import type { AccountUserLookup, AdminUsersQuery } from "@atelier/contracts";

type LookupRow = {
  id: string;
  auth_user_id: string;
  full_name: string;
  email: string;
  role: AccountUserLookup["role"];
  created_at: string;
  suspended_at: string | null;
  suspension_reason: string | null;
  reported_at: string | null;
};

const lookupSelect = `
  select u.id::text, u.auth_user_id::text, u.full_name, u.email, u.role, u.created_at::text,
         u.suspended_at::text, u.suspension_reason,
         (select max(r.created_at)::text from account.suspension_reports r where r.user_id = u.id and r.created_at >= u.suspended_at) as reported_at
  from account.users u`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toLookup(row: LookupRow): AccountUserLookup {
  return {
    id: row.id,
    authUserId: row.auth_user_id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
    ...(row.suspended_at ? { suspendedAt: row.suspended_at } : {}),
    ...(row.suspension_reason ? { suspensionReason: row.suspension_reason } : {}),
    ...(row.reported_at ? { reportedAt: row.reported_at } : {}),
  };
}

/** Makes `%`, `_` and `\` literal inside a LIKE pattern (used with `escape '\'`). */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listUsers(options: AdminUsersQuery): Promise<{ items: AccountUserLookup[]; total: number }> {
  // One WHERE for the count and the rows, placeholders numbered as the params are added.
  const params: unknown[] = [options.role];
  const where = ["u.role = $1"];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    where.push(sql.replaceAll("?", `$${params.length}`));
  };
  if (options.status === "suspended") where.push("u.suspended_at is not null");
  if (options.status === "active") where.push("u.suspended_at is null");
  if (options.q) add("(u.full_name ilike '%' || ? || '%' escape '\\' or u.email ilike '%' || ? || '%' escape '\\')", escapeLike(options.q));
  if (options.from) add("u.created_at >= ?", options.from);
  if (options.to) add("u.created_at < ?", options.to);
  const clause = where.join(" and ");

  const count = await query<{ count: string }>(`select count(*)::text as count from account.users u where ${clause}`, params);
  const rows = await query<LookupRow>(
    `${lookupSelect} where ${clause} order by u.created_at desc, u.id desc limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, options.limit, (options.page - 1) * options.limit],
  );
  return { total: Number(count[0]?.count ?? 0), items: rows.map(toLookup) };
}

/** Internal `account.users.id` values (what artist profiles reference). Unknown ids are simply absent. */
export async function findUsersByIds(ids: string[]): Promise<AccountUserLookup[]> {
  const valid = ids.filter((id) => UUID.test(id));
  if (valid.length === 0) return [];
  const rows = await query<LookupRow>(`${lookupSelect} where u.id = any($1::uuid[])`, [valid]);
  return rows.map(toLookup);
}

/** Same lookup as findUsersByIds, addressed by Supabase auth user id (what orders and complaints store). Unknown ids are absent. */
export async function findUsersByAuthIds(authIds: string[]): Promise<AccountUserLookup[]> {
  const valid = authIds.filter((id) => UUID.test(id));
  if (valid.length === 0) return [];
  const rows = await query<LookupRow>(`${lookupSelect} where u.auth_user_id = any($1::uuid[])`, [valid]);
  return rows.map(toLookup);
}

export async function findUserById(id: string): Promise<AccountUserLookup | null> {
  if (!UUID.test(id)) return null;
  const rows = await query<LookupRow>(`${lookupSelect} where u.id = $1::uuid`, [id]);
  return rows[0] ? toLookup(rows[0]) : null;
}

export type SuspensionError = "NOT_FOUND" | "ACTOR_NOT_ADMIN" | "SELF" | "ADMIN_TARGET";

/**
 * Suspend (`reason` set) or reactivate (`reason` null). Idempotent: asking for the state the account is already in
 * returns it unchanged and writes no history. Admins are never suspended, and nobody suspends themself.
 */
export async function setSuspension(targetId: string, actorAuthUserId: string, reason: string | null): Promise<{ user: AccountUserLookup } | { error: SuspensionError }> {
  if (!UUID.test(targetId)) return { error: "NOT_FOUND" };
  return transaction(async (client: PoolClient) => {
    const targets = await query<LookupRow & { suspended_at: string | null }>(`${lookupSelect} where u.id = $1::uuid for update of u`, [targetId], client);
    const target = targets[0];
    if (!target) return { error: "NOT_FOUND" as const };
    const actors = await query<{ id: string; role: string }>(`select id::text, role from account.users where auth_user_id = $1::uuid`, [actorAuthUserId], client);
    const actor = actors[0];
    if (!actor || actor.role !== "admin") return { error: "ACTOR_NOT_ADMIN" as const };
    if (actor.id === target.id) return { error: "SELF" as const };
    if (target.role === "admin") return { error: "ADMIN_TARGET" as const };

    const suspending = reason !== null;
    if (suspending === (target.suspended_at !== null)) return { user: toLookup(target) };

    await query(
      suspending
        ? `update account.users set suspended_at = now(), suspension_reason = $2, suspended_by = $3::uuid, updated_at = now() where id = $1::uuid`
        : `update account.users set suspended_at = null, suspension_reason = null, suspended_by = null, updated_at = now() where id = $1::uuid`,
      suspending ? [targetId, reason, actor.id] : [targetId],
      client,
    );
    await query(
      `insert into account.admin_actions (target_user_id, actor_id, action, reason) values ($1::uuid, $2::uuid, $3, $4)`,
      [targetId, actor.id, suspending ? "suspend" : "reactivate", reason],
      client,
    );
    const updated = await query<LookupRow>(`${lookupSelect} where u.id = $1::uuid`, [targetId], client);
    return { user: toLookup(updated[0]!) };
  });
}

export async function listAdminActions(targetId: string): Promise<{ action: "suspend" | "reactivate"; reason: string | null; actorName: string; createdAt: string }[]> {
  if (!UUID.test(targetId)) return [];
  const rows = await query<{ action: "suspend" | "reactivate"; reason: string | null; actor_name: string; created_at: string }>(
    `select a.action, a.reason, u.full_name as actor_name, a.created_at::text
     from account.admin_actions a join account.users u on u.id = a.actor_id
     where a.target_user_id = $1::uuid order by a.created_at desc, a.id desc`,
    [targetId],
  );
  return rows.map((r) => ({ action: r.action, reason: r.reason, actorName: r.actor_name, createdAt: r.created_at }));
}
