import { pricingStatus, type PricingOverview, type SaleSettings } from "@atelier/contracts";
import { query, transaction } from "@atelier/persistence";

type SettingsRow = { enabled: boolean; discount_percent: string; starts_at: Date | string | null; ends_at: Date | string | null };

const OFF: SaleSettings = { enabled: false, discountPercent: 10, startsAt: null, endsAt: null };
const iso = (value: Date | string | null): string | null => (value === null ? null : new Date(value).toISOString());

function toSettings(row: SettingsRow | undefined): SaleSettings {
  return row ? { enabled: row.enabled, discountPercent: Number(row.discount_percent), startsAt: iso(row.starts_at), endsAt: iso(row.ends_at) } : OFF;
}

const sameSettings = (a: SaleSettings, b: SaleSettings) =>
  a.enabled === b.enabled && a.discountPercent === b.discountPercent && a.startsAt === b.startsAt && a.endsAt === b.endsAt;

export async function getSaleSettings(): Promise<SaleSettings> {
  const rows = await query<SettingsRow>(`select enabled, discount_percent::text, starts_at, ends_at from artist_artwork.pricing_settings where id = 1`);
  return toSettings(rows[0]);
}

export async function getPricingOverview(now = new Date()): Promise<PricingOverview> {
  const settings = await getSaleSettings();
  const rows = await query<{ actor: string; created_at: Date | string; before: SaleSettings | null; after: SaleSettings }>(
    `select actor, created_at, before, after from artist_artwork.pricing_audit order by created_at desc limit 5`,
  );
  return {
    settings,
    status: pricingStatus(settings, now),
    history: rows.map((row) => ({ actor: row.actor, at: new Date(row.created_at).toISOString(), before: row.before, after: row.after })),
  };
}

/** Returns false (and writes no audit row) when nothing changed, so a double click is harmless. */
export async function saveSaleSettings(next: SaleSettings, actor: string): Promise<boolean> {
  return transaction(async (client) => {
    const current = await client.query<SettingsRow>(`select enabled, discount_percent::text, starts_at, ends_at from artist_artwork.pricing_settings where id = 1 for update`);
    const before = toSettings(current.rows[0]);
    const after: SaleSettings = { ...next, startsAt: iso(next.startsAt), endsAt: iso(next.endsAt) };
    if (sameSettings(before, after)) return false;
    await client.query(
      `update artist_artwork.pricing_settings set enabled = $1, discount_percent = $2, starts_at = $3, ends_at = $4, updated_by = $5, updated_at = now() where id = 1`,
      [after.enabled, after.discountPercent, after.startsAt, after.endsAt, actor],
    );
    await client.query(`insert into artist_artwork.pricing_audit (actor, before, after) values ($1, $2::jsonb, $3::jsonb)`, [actor, JSON.stringify(before), JSON.stringify(after)]);
    return true;
  });
}
