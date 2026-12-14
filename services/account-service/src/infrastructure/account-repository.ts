import { query } from "@atelier/persistence";
import { InternalServiceError, requestInternalService } from "@atelier/config/service-client";

export interface AccountUser {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  role: "buyer" | "artist" | "admin";
  createdAt: string;
  artistId?: string;
  suspendedAt?: string;
  suspensionReason?: string;
}

type AccountRow = {
  internal_id: string;
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: AccountUser["role"];
  created_at: string;
  suspended_at: string | null;
  suspension_reason: string | null;
};

/**
 * Artist & Artwork owns the artist_profiles table; Account only owns the
 * association's *existence*, resolved by calling that service rather than
 * joining across schemas from this process.
 */
async function findArtistIdForUser(internalUserId: string, correlationId: string): Promise<string | undefined> {
  try {
    const artist = await requestInternalService<{ id: string }>("artist-artwork", `/v1/artist-artwork/artists/by-user/${encodeURIComponent(internalUserId)}`, { correlationId });
    return artist.id;
  } catch (error) {
    if (error instanceof InternalServiceError && error.status === 404) return undefined;
    throw error;
  }
}

/** Idempotent — safe to call on every sync of an artist-role account, not just the first. */
async function ensureArtistProfileForUser(internalUserId: string, displayName: string, correlationId: string): Promise<void> {
  await requestInternalService("artist-artwork", `/v1/artist-artwork/artists/by-user/${encodeURIComponent(internalUserId)}`, {
    method: "POST",
    body: { displayName },
    correlationId,
  });
}

async function mapUser(row: AccountRow, correlationId: string): Promise<AccountUser> {
  const artistId = await findArtistIdForUser(row.internal_id, correlationId);
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    ...(row.phone ? { phone: row.phone } : {}),
    role: row.role,
    createdAt: row.created_at,
    ...(artistId ? { artistId } : {}),
    ...(row.suspended_at ? { suspendedAt: row.suspended_at } : {}),
    ...(row.suspension_reason ? { suspensionReason: row.suspension_reason } : {}),
  };
}

const userSelect = `
  select u.id::text as internal_id, u.auth_user_id::text as id, u.full_name, u.email, u.phone, u.role,
         u.created_at::text as created_at, u.suspended_at::text as suspended_at, u.suspension_reason
  from account.users u
`;

export async function findByAuthUserId(authUserId: string, correlationId: string): Promise<AccountUser | null> {
  const rows = await query<AccountRow>(`${userSelect} where u.auth_user_id = $1::uuid`, [authUserId]);
  return rows[0] ? await mapUser(rows[0], correlationId) : null;
}

export async function syncAuthUser(input: {
  authUserId: string;
  email: string;
  fullName?: string;
  phone?: string;
  role?: "buyer" | "artist";
}, correlationId: string): Promise<AccountUser> {
  const upserted = await query<AccountRow>(
    `with upserted as (
      insert into account.users (auth_user_id, full_name, email, phone, role)
      values ($1::uuid, $3, $2, $4, coalesce($5, 'buyer'))
      on conflict (auth_user_id) do update set
        email = excluded.email,
        -- The sync runs on every request with Supabase's copy, which can be stale or empty: it only fills a profile that has
        -- no name yet (or just the email as a stand-in) and never wipes an edited name or phone.
        full_name = case when account.users.full_name in ('', account.users.email) and excluded.full_name <> '' then excluded.full_name else account.users.full_name end,
        phone = coalesce(nullif(excluded.phone, ''), account.users.phone),
        updated_at = now()
      returning *
    )
    select u.id::text as internal_id, u.auth_user_id::text as id, u.full_name, u.email, u.phone, u.role,
           u.created_at::text as created_at, u.suspended_at::text as suspended_at, u.suspension_reason
    from upserted u`,
    [input.authUserId, input.email, input.fullName ?? "", input.phone ?? null, input.role ?? null],
  );
  if (!upserted[0]) throw new Error("Account profile was not persisted");
  // Role only ever takes effect on first insert (see coalesce above), so a
  // repeat sync can't be used to change an existing account's role. But a
  // freshly-provisioned artist still needs their artist_profiles row, and a
  // profile lost to a prior partial failure should self-heal on next login.
  if (upserted[0].role === "artist") {
    await ensureArtistProfileForUser(upserted[0].internal_id, upserted[0].full_name || input.email, correlationId);
  }
  return await mapUser(upserted[0], correlationId);
}

export async function updateProfile(authUserId: string, input: { fullName: string; phone?: string }, correlationId: string): Promise<AccountUser | null> {
  const rows = await query<AccountRow>(
    `${userSelect}
     where u.auth_user_id = $1::uuid`,
    [authUserId],
  );
  if (!rows[0]) return null;
  await query(
    `update account.users set full_name = $2, phone = coalesce($3, phone), updated_at = now()
     where auth_user_id = $1::uuid`,
    [authUserId, input.fullName, input.phone ?? null],
  );
  return findByAuthUserId(authUserId, correlationId);
}

/** Display names only (no email/phone) for a batch of auth user ids. */
export async function findNames(authUserIds: string[]): Promise<{ id: string; fullName: string }[]> {
  if (authUserIds.length === 0) return [];
  const rows = await query<{ id: string; full_name: string }>(
    `select auth_user_id::text as id, full_name from account.users where auth_user_id = any($1::uuid[])`,
    [authUserIds],
  );
  return rows.map((r) => ({ id: r.id, fullName: r.full_name }));
}
