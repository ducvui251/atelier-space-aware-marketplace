import { query } from "@atelier/persistence";

export type SiteBanner = { text: string; enabled: boolean };

export async function getSiteBanner(): Promise<SiteBanner> {
  const rows = await query<{ banner_text: string; banner_enabled: boolean }>(`select banner_text, banner_enabled from admin.site_settings where id = 1`);
  return { text: rows[0]?.banner_text ?? "", enabled: rows[0]?.banner_enabled ?? false };
}

export async function saveSiteBanner(input: SiteBanner): Promise<void> {
  await query(`update admin.site_settings set banner_text = $1, banner_enabled = $2, updated_at = now() where id = 1`, [input.text, input.enabled]);
}
