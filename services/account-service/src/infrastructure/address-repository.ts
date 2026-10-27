import { query, transaction, type PoolClient } from "@atelier/persistence";
import { MAX_ADDRESSES, type Address, type AddressInput, type AddressUpdate } from "@atelier/contracts";

type Row = {
  id: string; label: string | null; full_name: string; phone: string; contact_email: string | null; address: string; city: string;
  state: string | null; postal_code: string; country: string; is_default: boolean;
};

const columns = `a.id::text, a.label, a.full_name, a.phone, a.contact_email, a.address, a.city, a.state, a.postal_code, a.country, a.is_default`;

const toAddress = (row: Row): Address => ({
  id: row.id,
  ...(row.label ? { label: row.label } : {}),
  fullName: row.full_name,
  phone: row.phone,
  ...(row.contact_email ? { contactEmail: row.contact_email } : {}),
  address: row.address,
  city: row.city,
  ...(row.state ? { state: row.state } : {}),
  postalCode: row.postal_code,
  country: row.country,
  isDefault: row.is_default,
});

export type AddressError = "NOT_FOUND" | "TOO_MANY";

/** The caller's account row, locked, so two requests of one customer cannot both pass the limit or both become the default. */
async function lockUser(client: PoolClient, authUserId: string): Promise<string | null> {
  const rows = await query<{ id: string }>(`select id::text from account.users where auth_user_id = $1::uuid for update`, [authUserId], client);
  return rows[0]?.id ?? null;
}

/** Default first, then oldest first. */
export async function listAddresses(authUserId: string): Promise<Address[]> {
  const rows = await query<Row>(
    `select ${columns} from account.addresses a join account.users u on u.id = a.user_id where u.auth_user_id = $1::uuid order by a.is_default desc, a.created_at, a.id`,
    [authUserId],
  );
  return rows.map(toAddress);
}

export async function createAddress(authUserId: string, input: AddressInput): Promise<{ address: Address } | { error: AddressError }> {
  return transaction(async (client) => {
    const userId = await lockUser(client, authUserId);
    if (!userId) return { error: "NOT_FOUND" as const };
    const count = Number((await query<{ n: string }>(`select count(*)::text as n from account.addresses where user_id = $1::uuid`, [userId], client))[0]?.n ?? 0);
    if (count >= MAX_ADDRESSES) return { error: "TOO_MANY" as const };
    // The first address is the default; a later one only if asked, and then it takes the place of the old default.
    const makeDefault = count === 0 || input.isDefault === true;
    if (makeDefault) await query(`update account.addresses set is_default = false, updated_at = now() where user_id = $1::uuid and is_default`, [userId], client);
    const inserted = await query<Row>(
      `insert into account.addresses (user_id, label, full_name, phone, contact_email, address, city, state, postal_code, country, is_default)
       values ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       returning id::text, label, full_name, phone, contact_email, address, city, state, postal_code, country, is_default`,
      [userId, input.label ?? null, input.fullName, input.phone, input.contactEmail || null, input.address, input.city, input.state || null, input.postalCode, input.country, makeDefault],
      client,
    );
    return { address: toAddress(inserted[0]!) };
  });
}

export async function updateAddress(authUserId: string, id: string, patch: AddressUpdate): Promise<{ address: Address } | { error: AddressError }> {
  return transaction(async (client) => {
    const userId = await lockUser(client, authUserId);
    if (!userId) return { error: "NOT_FOUND" as const };
    const current = await query<Row>(`select ${columns} from account.addresses a where a.id::text = $1 and a.user_id = $2::uuid for update`, [id, userId], client);
    if (!current[0]) return { error: "NOT_FOUND" as const };
    const row = current[0];
    // A default address cannot be un-defaulted directly: make another one the default instead.
    const makeDefault = patch.isDefault === true && !row.is_default;
    if (makeDefault) await query(`update account.addresses set is_default = false, updated_at = now() where user_id = $1::uuid and is_default`, [userId], client);
    const pick = <K extends keyof AddressUpdate>(key: K, old: unknown) => (patch[key] !== undefined ? patch[key] : old);
    const updated = await query<Row>(
      `update account.addresses set label = $3, full_name = $4, phone = $5, contact_email = $6, address = $7, city = $8, state = $9, postal_code = $10, country = $11, is_default = $12, updated_at = now()
       where id::text = $1 and user_id = $2::uuid
       returning id::text, label, full_name, phone, contact_email, address, city, state, postal_code, country, is_default`,
      [
        id, userId, pick("label", row.label) || null, pick("fullName", row.full_name), pick("phone", row.phone), pick("contactEmail", row.contact_email) || null,
        pick("address", row.address), pick("city", row.city), pick("state", row.state) || null, pick("postalCode", row.postal_code), pick("country", row.country),
        row.is_default || makeDefault,
      ],
      client,
    );
    return { address: toAddress(updated[0]!) };
  });
}

/** Deleting the default promotes the oldest remaining address, so a customer with addresses always has a default. */
export async function deleteAddress(authUserId: string, id: string): Promise<{ ok: true } | { error: AddressError }> {
  return transaction(async (client) => {
    const userId = await lockUser(client, authUserId);
    if (!userId) return { error: "NOT_FOUND" as const };
    const removed = await query<{ is_default: boolean }>(`delete from account.addresses where id::text = $1 and user_id = $2::uuid returning is_default`, [id, userId], client);
    if (!removed[0]) return { error: "NOT_FOUND" as const };
    if (removed[0].is_default) {
      await query(
        `update account.addresses set is_default = true, updated_at = now()
         where id = (select id from account.addresses where user_id = $1::uuid order by created_at, id limit 1)`,
        [userId],
        client,
      );
    }
    return { ok: true as const };
  });
}
