import { randomUUID } from "node:crypto";
import { decideAiDetection, DEFAULT_AI_DETECT_THRESHOLD, DEFAULT_AI_PROMPT_MATCH_THRESHOLD, isAiLabelled, type AiDetectionStatus, type Artist, type Artwork, type CreationMethod } from "@atelier/contracts";
import { query, transaction, type PoolClient } from "@atelier/persistence";
import { writeOutboxEvent } from "@atelier/events";
import { notifyAdmin } from "@atelier/config/admin-notify";
import { DUPLICATE_HAMMING_THRESHOLD, decideDuplicate, type DuplicateOutcome } from "../domain/duplicate-image.ts";
import { ARTIST_ARTWORK_ORDER_BY, buildArtistArtworkPagination, normalizeArtistArtworkPagination, type ArtistArtworkPaginationMetadata } from "../pagination.ts";

const SCHEMA = "artist_artwork";

type ArtworkRow = {
  id: string; title: string; artist_id: string; artist: string; price: string; currency: string;
  width_cm: string; height_cm: string; medium: string | null; styles: string[]; dominant_colors: string[];
  edition_type: Artwork["editionType"]; availability: Artwork["availability"];
  verification_status: Artwork["verificationStatus"]; image_url: string | null; orientation: Artwork["orientation"];
  creation_year: number | null; description: string | null;
  verification_note: string | null; reviewed_by: string | null; reviewed_at: string | null;
  package_weight_grams: string | null; shipping_method: Artwork["shippingMethod"]; flat_rate_amount: string | null;
  created_at: string; updated_at: string; pending_changes: ArtworkChange[] | null;
  creation_method: CreationMethod; ai_tool: string | null; ai_prompt: string | null; ai_metadata_hit: boolean;
  ai_score: string | null; ai_model: string | null; ai_prompt_score: string | null; ai_detection_status: AiDetectionStatus;
};

type ArtworkChange = { field: string; label: string; from: string; to: string };

type ArtistRow = {
  id: string; user_id: string | null; display_name: string; location: string | null; nationality: string | null;
  bio: string | null; verification_status: Artist["verificationStatus"]; image_url: string | null; portfolio_url: string | null;
  verification_note: string | null; reviewed_by: string | null; reviewed_at: string | null;
  resubmission_message: string | null; resubmitted_at: string | null; suspended: boolean;
  origin_postal_code: string | null; origin_country: string | null; origin_phone: string | null; origin_email: string | null; origin_state: string | null;
};

const artworkSql = `
  select a.id::text, a.title, a.artist_id::text, ap.display_name as artist,
         a.price::text, a.currency, a.width_cm::text, a.height_cm::text, a.medium,
         a.styles, a.dominant_colors, a.edition_type, a.availability, a.verification_status,
         ai.image_url, a.orientation, a.creation_year, a.description,
         a.verification_note, a.reviewed_by::text, a.reviewed_at::text,
         a.package_weight_grams::text, a.shipping_method, a.flat_rate_amount::text,
         a.created_at::text, a.updated_at::text, a.pending_changes,
         a.creation_method, a.ai_tool, a.ai_prompt, a.ai_metadata_hit, a.ai_score::text, a.ai_model,
         a.ai_prompt_score::text, a.ai_detection_status
  from artist_artwork.artworks a
  join artist_artwork.artist_profiles ap on ap.id = a.artist_id
  left join lateral (
    select image_url from artist_artwork.artwork_images where artwork_id = a.id order by is_primary desc, created_at limit 1
  ) ai on true
`;

function asStrings(value: unknown): string[] { return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []; }

function mapArtwork(row: ArtworkRow): Artwork {
  return {
    id: row.id, title: row.title, artistId: row.artist_id, artist: row.artist,
    price: Number(row.price), currency: row.currency, widthCm: Number(row.width_cm), heightCm: Number(row.height_cm),
    medium: row.medium ?? "", style: asStrings(row.styles), dominantColors: asStrings(row.dominant_colors),
    editionType: row.edition_type, availability: row.availability, verificationStatus: row.verification_status,
    imageUrl: row.image_url ?? "", orientation: row.orientation, year: row.creation_year ?? 0,
    shippingMethod: row.shipping_method,
    ...(row.description ? { description: row.description } : {}),
    ...(row.verification_note ? { verificationNote: row.verification_note } : {}),
    ...(row.reviewed_by ? { reviewedBy: row.reviewed_by } : {}),
    ...(row.reviewed_at ? { reviewedAt: row.reviewed_at } : {}),
    ...(row.package_weight_grams ? { packageWeightGrams: Number(row.package_weight_grams) } : {}),
    ...(row.flat_rate_amount ? { flatRateAmount: Number(row.flat_rate_amount) } : {}),
    createdAt: row.created_at, updatedAt: row.updated_at,
    ...(row.pending_changes && row.pending_changes.length > 0 ? { pendingChanges: row.pending_changes } : {}),
    creationMethod: row.creation_method, aiDetectionStatus: row.ai_detection_status,
    ...(row.ai_metadata_hit ? { aiMetadataHit: true } : {}),
    ...(row.ai_tool ? { aiTool: row.ai_tool } : {}),
    ...(row.ai_prompt ? { aiPrompt: row.ai_prompt } : {}),
    ...(row.ai_score !== null ? { aiScore: Number(row.ai_score) } : {}),
    ...(row.ai_model ? { aiModel: row.ai_model } : {}),
    ...(row.ai_prompt_score !== null ? { aiPromptScore: Number(row.ai_prompt_score) } : {}),
  };
}

const aiThresholds = () => ({
  threshold: Number(process.env.AI_DETECT_THRESHOLD ?? DEFAULT_AI_DETECT_THRESHOLD),
  promptThreshold: Number(process.env.AI_PROMPT_MATCH_THRESHOLD ?? DEFAULT_AI_PROMPT_MATCH_THRESHOLD),
});

type Provenance = {
  creationMethod?: CreationMethod; aiTool?: string; aiPrompt?: string;
  aiMetadataHit?: boolean; aiScore?: number; aiModel?: string; aiPromptScore?: number;
  /** Perceptual hash of the image (signed 64-bit decimal), for near-duplicate lookup. */
  phash?: string;
};

/** The AI-label change worth telling Catalog (drop/restore the shop listing) and Room Preview (re-sync AI exhibitions). */
async function emitAiStatusChanged(client: PoolClient, artwork: { id: string; artistId: string; creationMethod?: CreationMethod; aiMetadataHit?: boolean; aiDetectionStatus: AiDetectionStatus }, correlationId: string): Promise<void> {
  await writeOutboxEvent(client, SCHEMA, {
    type: "ArtworkAiStatusChanged",
    aggregateId: artwork.id,
    correlationId,
    payload: { artworkId: artwork.id, artistId: artwork.artistId, aiLabelled: isAiLabelled(artwork), aiDetectionStatus: artwork.aiDetectionStatus },
  });
}

function mapArtist(row: ArtistRow): Artist {
  return {
    id: row.id, ...(row.user_id ? { userId: row.user_id } : {}), displayName: row.display_name,
    location: row.location ?? "", nationality: row.nationality ?? "", bio: row.bio ?? "",
    verificationStatus: row.verification_status, imageUrl: row.image_url ?? "", ...(row.portfolio_url ? { portfolioUrl: row.portfolio_url } : {}),
    ...(row.verification_note ? { verificationNote: row.verification_note } : {}),
    ...(row.resubmission_message ? { resubmissionMessage: row.resubmission_message } : {}),
    ...(row.resubmitted_at ? { resubmittedAt: row.resubmitted_at } : {}),
    ...(row.suspended ? { suspended: true } : {}),
    ...(row.reviewed_by ? { reviewedBy: row.reviewed_by } : {}),
    ...(row.reviewed_at ? { reviewedAt: row.reviewed_at } : {}),
    ...(row.origin_postal_code ? { originPostalCode: row.origin_postal_code } : {}),
    ...(row.origin_country ? { originCountry: row.origin_country } : {}),
    ...(row.origin_phone ? { originPhone: row.origin_phone } : {}),
    ...(row.origin_email ? { originEmail: row.origin_email } : {}),
    ...(row.origin_state ? { originState: row.origin_state } : {}),
  };
}

/**
 * Defaults to the public listing (Gateway's direct catalog pages, Catalog &
 * Discovery's read-model source, Commerce's checkout availability check,
 * Recommendation's suggestions) — only artist-approved work belongs there.
 * Pass includeAllStatuses for the one legitimate internal exception: Admin's
 * verification queue and pending counts, which must see pending artworks to
 * do their job. Callers that need an artist's own full listing use
 * listPersistedArtistArtworks below instead.
 */
export async function listPersistedArtworks(options: { includeAllStatuses?: boolean; limit?: number; availability?: Artwork["availability"]; styles?: string[] } = {}): Promise<Artwork[]> {
  const params: unknown[] = [];
  const extra: string[] = [];
  if (options.availability) { params.push(options.availability); extra.push(`a.availability = $${params.length}`); }
  if (options.styles?.length) { params.push(options.styles); extra.push(`a.styles ?| $${params.length}::text[]`); }
  const base = publicArtworkWhere(options);
  const filter = extra.length ? `${base ? " and " : " where "}${extra.join(" and ")}` : "";
  let limit = "";
  // The list has never had an ORDER BY, so it came back in table order; with a limit the planner may pick another scan, so pin that order.
  if (options.limit) { params.push(options.limit); limit = ` order by a.ctid limit $${params.length}`; }
  return (await query<ArtworkRow>(`${artworkSql} ${base}${filter}${limit}`, params)).map(mapArtwork);
}

/**
 * Public listings: verified work of artists who are not suspended, and not AI-labelled (those are display-only and
 * live in AI exhibitions, never in a shop listing). The admin view (all statuses) sees everything.
 */
export function publicArtworkWhere(options: { includeAllStatuses?: boolean }): string {
  return options.includeAllStatuses ? "" : `where a.verification_status = 'verified' and not ap.suspended and not ${AI_LABELLED_SQL}`;
}

/** Public artist list: verified artists who are not suspended. */
export function publicArtistWhere(options: { includeAllStatuses?: boolean }): string {
  return options.includeAllStatuses ? "" : "where verification_status = 'verified' and not suspended";
}

/**
 * Hard delete for the admin. A pending or committed reservation means the artwork is being bought or was sold, so it is
 * refused; finished (released / expired) reservations are removed first because their foreign key would block the delete.
 * Images and tags go with the artwork (cascade).
 */
export async function deletePersistedArtwork(id: string): Promise<"deleted" | "not-found" | "reserved"> {
  return transaction(async (client) => {
    const found = await query<{ id: string }>(`select id::text from artist_artwork.artworks where id::text = $1 for update`, [id], client);
    if (!found[0]) return "not-found" as const;
    const live = await query<{ n: string }>(`select count(*)::text as n from artist_artwork.inventory_reservations where artwork_id::text = $1 and status in ('pending', 'committed')`, [id], client);
    if (Number(live[0]?.n ?? 0) > 0) return "reserved" as const;
    await query(`delete from artist_artwork.inventory_reservations where artwork_id::text = $1`, [id], client);
    await query(`delete from artist_artwork.artworks where id::text = $1`, [id], client);
    return "deleted" as const;
  });
}

/** Mirrors an account suspension onto the artist profile owned by that account. Idempotent; false when the account has no artist profile. */
export async function setArtistSuspendedByUser(userId: string, suspended: boolean): Promise<boolean> {
  const rows = await query<{ id: string }>(`update artist_artwork.artist_profiles set suspended = $2, updated_at = now() where user_id::text = $1 returning id::text`, [userId, suspended]);
  return rows.length > 0;
}

/** Just the given artworks (checkout / shipping quote), same visibility rules as listPersistedArtworks. */
export async function listPersistedArtworksByIds(ids: string[], options: { includeAllStatuses?: boolean } = {}): Promise<Artwork[]> {
  if (ids.length === 0) return [];
  const verified = options.includeAllStatuses ? "" : " and a.verification_status = 'verified'";
  return (await query<ArtworkRow>(`${artworkSql} where a.id = any($1::uuid[])${verified}`, [ids])).map(mapArtwork);
}

/**
 * Verification counts for Admin's overview (pending/verified/rejected, both
 * entities) — a single grouped COUNT instead of what getStats() used to do:
 * fetch listPersistedArtworks({includeAllStatuses}) (the *whole* catalog,
 * 3.5MB+ once Met/Cleveland imports pushed it past 4600 rows) just to
 * .filter().length it in memory. Caught live: under Promise.allSettled's
 * concurrent load that fetch could miss its 3s internal timeout, silently
 * settling as "rejected" and reporting 0 for every artwork status.
 */
export async function countVerificationStatuses(): Promise<{ artists: Record<string, number>; artworks: Record<string, number>; oldestPendingAt: { artworks: string | null; artists: string | null } }> {
  // ISO text built in SQL: Postgres' own "+00" text reads as "Invalid Date" in a browser.
  const iso = (column: string) => `to_char(min(${column}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
  const [artworkRows, artistRows, oldestArtwork, oldestArtist] = await Promise.all([
    query<{ verification_status: string; count: string }>(`select verification_status, count(*)::text as count from artist_artwork.artworks group by verification_status`),
    query<{ verification_status: string; count: string }>(`select verification_status, count(*)::text as count from artist_artwork.artist_profiles group by verification_status`),
    query<{ oldest: string | null }>(`select ${iso("updated_at")} as oldest from artist_artwork.artworks where verification_status = 'pending'`),
    query<{ oldest: string | null }>(`select ${iso("coalesce(resubmitted_at, created_at)")} as oldest from artist_artwork.artist_profiles where verification_status = 'pending'`),
  ]);
  const toCounts = (rows: { verification_status: string; count: string }[]) => {
    const counts: Record<string, number> = { pending: 0, verified: 0, rejected: 0 };
    for (const row of rows) counts[row.verification_status] = Number(row.count);
    return counts;
  };
  return {
    artworks: toCounts(artworkRows),
    artists: toCounts(artistRows),
    oldestPendingAt: { artworks: oldestArtwork[0]?.oldest ?? null, artists: oldestArtist[0]?.oldest ?? null },
  };
}

/**
 * Admin's artwork browser (verification history, not just the pending
 * queue): every artwork, optionally narrowed to one verification status,
 * paginated — not to be confused with the counts-only helper above.
 */
/** The "AI made" choice of the admin and artist lists: what the "Made with AI" tab holds, AI-labelled or declared AI-assisted. */
const AI_MADE_SQL = () => `(${AI_LABELLED_SQL} or a.creation_method = 'ai_assisted')`;

export async function listPersistedArtworksForAdmin(options: { status?: Artwork["verificationStatus"]; page: number; limit: number; q?: string; ai?: "yes" }): Promise<{ items: Artwork[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (options.status) {
    params.push(options.status);
    conditions.push(`a.verification_status = $${params.length}`);
  }
  const q = options.q?.trim();
  if (q) {
    params.push(`%${q}%`);
    conditions.push(`a.title ilike $${params.length}`);
  }
  if (options.ai) conditions.push(AI_MADE_SQL());
  const where = conditions.length ? `where ${conditions.join(" and ")}` : "";

  const countRows = await query<{ count: string }>(`select count(*)::text as count from artist_artwork.artworks a ${where}`, params);
  const total = Number(countRows[0]?.count ?? 0);

  const offset = (options.page - 1) * options.limit;
  const items = (await query<ArtworkRow>(
    `${artworkSql} ${where} order by a.reviewed_at desc nulls last, a.created_at desc limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, options.limit, offset],
  )).map(mapArtwork);
  return { items, total };
}

/**
 * page/limit are both optional with no default - omitting them returns the
 * full list unchanged (same convention as ArtworkSearchQuerySchema), which
 * every internal caller (orders, analytics, recommendations, the
 * exhibition builder's artwork picker) still relies on. Only the artist's
 * own /artist dashboard passes them, now that some artists own 900+
 * artworks after the Met/Cleveland imports. `q` (also optional) narrows to
 * a title substring match so an artist can find one listing among hundreds.
 */
/** Only the ids of an artist's artworks: cheap, for services that aggregate over them and must not load the artworks. */
export async function listPersistedArtistArtworkIds(artistId: string): Promise<string[]> {
  const rows = await query<{ id: string }>(`select id::text from artist_artwork.artworks where artist_id = $1::uuid`, [artistId]);
  return rows.map((r) => r.id);
}

/** The artist-scoped WHERE shared by the count and the rows; the artist scope is always `$1`. */
export function buildArtistArtworkWhere(artistId: string, options: { q?: string; status?: "pending" | "verified" | "rejected"; placement?: "in" | "out"; placedIds?: string[]; ai?: "yes" }): { where: string; params: unknown[] } {
  const q = options.q?.trim();
  const params: unknown[] = [artistId];
  let where = `a.artist_id = $1::uuid`;
  if (q) {
    params.push(`%${q}%`);
    where += ` and a.title ilike $${params.length}`;
  }
  if (options.status) {
    params.push(options.status);
    where += ` and a.verification_status = $${params.length}`;
  }
  if (options.placement) {
    // an empty list is fine: "in" then matches nothing and "out" matches everything
    params.push(options.placedIds ?? []);
    where += ` and ${options.placement === "out" ? "not " : ""}(a.id = any($${params.length}::uuid[]))`;
  }
  if (options.ai) where += ` and ${AI_MADE_SQL()}`;
  return { where, params };
}

export async function listPersistedArtistArtworks(artistId: string, options: { page?: number; limit?: number; q?: string; status?: "pending" | "verified" | "rejected"; placement?: "in" | "out"; placedIds?: string[]; ai?: "yes" } = {}): Promise<{ items: Artwork[]; total: number } & Partial<ArtistArtworkPaginationMetadata>> {
  const { where, params } = buildArtistArtworkWhere(artistId, options);

  const countRows = await query<{ count: string }>(`select count(*)::text as count from artist_artwork.artworks a where ${where}`, params);
  const total = Number(countRows[0]?.count ?? 0);
  if (options.page === undefined && options.limit === undefined) {
    const items = (await query<ArtworkRow>(`${artworkSql} where ${where} order by ${ARTIST_ARTWORK_ORDER_BY}`, params)).map(mapArtwork);
    return { items, total };
  }
  const pagination = normalizeArtistArtworkPagination(options)!;
  const metadata = buildArtistArtworkPagination(pagination.page, pagination.limit, total);
  const { page, limit } = metadata;
  const offset = (page - 1) * limit;
  const items = (await query<ArtworkRow>(
    `${artworkSql} where ${where} order by ${ARTIST_ARTWORK_ORDER_BY} limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, limit, offset],
  )).map(mapArtwork);
  return { items, ...metadata };
}

/**
 * An artist whose own profile isn't verified yet can't list artwork -
 * mirrors the same rule already enforced for placing artwork into an
 * exhibition (canUseArtwork), just at the point of creation instead.
 * Returns null (caller responds 403) rather than throwing, matching the
 * existing not-found/conflict-style null returns elsewhere in this file.
 */
export async function createPersistedArtwork(input: {
  artistId: string; title: string; description?: string; medium: string; widthCm: number; heightCm: number;
  year: number; price: number; currency: string; editionType: Artwork["editionType"]; orientation: Artwork["orientation"];
  dominantColors: string[]; style: string[]; imageUrl: string;
  packageWeightGrams?: number; shippingMethod?: Artwork["shippingMethod"]; flatRateAmount?: number;
} & Provenance, correlationId: string): Promise<Artwork | null> {
  const artist = await findPersistedArtist(input.artistId);
  if (!artist || artist.verificationStatus !== "verified") return null;

  const creationMethod = input.creationMethod ?? "human";
  // The same picture already ruled on for this artist keeps its ruling; a look-alike of someone else's work is reported below.
  const duplicate = await duplicateOutcome(input.phash, input.artistId);
  const aiDetectionStatus = inheritedStatus(creationMethod, duplicate)
    ?? decideAiDetection({ creationMethod, metadataHit: input.aiMetadataHit, score: input.aiScore, promptScore: input.aiPromptScore, ...aiThresholds() });
  const aiOnly = creationMethod === "ai_generated";
  const id = await transaction(async (client) => {
    const inserted = await client.query<{ id: string }>(
      `insert into artist_artwork.artworks (artist_id, title, description, medium, width_cm, height_cm, creation_year, price, currency, edition_type, availability, verification_status, orientation, dominant_colors, styles, package_weight_grams, shipping_method, flat_rate_amount, creation_method, ai_tool, ai_prompt, ai_metadata_hit, ai_score, ai_model, ai_prompt_score, ai_detection_status, phash)
       values ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'available', 'pending', $11, $12::jsonb, $13::jsonb, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25::bigint) returning id::text`,
      // A display-only AI work carries no price, shipping or edition: it is never sold.
      [input.artistId, input.title, input.description ?? null, input.medium, input.widthCm, input.heightCm, input.year, aiOnly ? 0 : input.price, input.currency, aiOnly ? "original" : input.editionType, input.orientation, JSON.stringify(input.dominantColors), JSON.stringify(input.style), aiOnly ? null : input.packageWeightGrams ?? null, aiOnly ? "calculated" : input.shippingMethod ?? "calculated", aiOnly ? null : input.flatRateAmount ?? null,
        creationMethod, input.aiTool ?? null, input.aiPrompt ?? null, input.aiMetadataHit ?? false, input.aiScore ?? null, input.aiModel ?? null, input.aiPromptScore ?? null, aiDetectionStatus, input.phash ?? null],
    );
    const artworkId = inserted.rows[0].id;
    await client.query(`insert into artist_artwork.artwork_images (artwork_id, image_url, is_primary) values ($1::uuid, $2, true)`, [artworkId, input.imageUrl]);
    await writeOutboxEvent(client, SCHEMA, {
      type: "ArtworkPublished",
      aggregateId: artworkId,
      correlationId,
      payload: { artworkId, artistId: input.artistId, title: input.title, artistName: artist.displayName },
    });
    if (isAiLabelled({ creationMethod, aiMetadataHit: input.aiMetadataHit, aiDetectionStatus })) {
      await emitAiStatusChanged(client, { id: artworkId, artistId: input.artistId, creationMethod, aiMetadataHit: input.aiMetadataHit, aiDetectionStatus }, correlationId);
    }
    return artworkId;
  });
  const artwork = await findPersistedArtwork(id);
  if (!artwork) throw new Error("Artwork was not persisted");
  reportPossibleCopy(duplicate, artwork);
  return artwork;
}

/** Looks the picture up by its perceptual hash (within DUPLICATE_HAMMING_THRESHOLD bits of 64); nothing to do without a hash. */
async function duplicateOutcome(phash: string | undefined, artistId: string, excludeId?: string): Promise<DuplicateOutcome> {
  if (!phash) return {};
  const rows = await query<{ id: string; artist_id: string; title: string; ai_detection_status: AiDetectionStatus }>(
    `select id::text, artist_id::text, title, ai_detection_status from artist_artwork.artworks
      where phash is not null and bit_count((phash # $1::bigint)::bit(64)) <= $2 and ($3::uuid is null or id <> $3::uuid) limit 20`,
    [phash, DUPLICATE_HAMMING_THRESHOLD, excludeId ?? null],
  );
  return decideDuplicate(rows.map((row) => ({ id: row.id, artistId: row.artist_id, title: row.title, aiDetectionStatus: row.ai_detection_status })), artistId);
}

/**
 * The ruling an admin already made on this artist's copy of the picture, unless the artist now openly declares the
 * work AI-generated (then the declaration stands: it is already on the AI side).
 */
function inheritedStatus(creationMethod: CreationMethod, duplicate: DuplicateOutcome): AiDetectionStatus | undefined {
  return creationMethod === "ai_generated" ? undefined : duplicate.inheritStatus;
}

/** Best effort: tells the admin's bell that a new upload looks like another artist's work. Never fails the upload. */
function reportPossibleCopy(duplicate: DuplicateOutcome, artwork: { id: string; title: string; artist: string }): void {
  if (!duplicate.copyOf) return;
  void notifyAdmin({
    type: "PossibleCopy",
    title: "Possible copied artwork",
    body: `"${artwork.title}" by ${artwork.artist} looks like "${duplicate.copyOf.title}" by another artist.`.slice(0, 300),
    link: "/admin/artworks/pending",
  });
}

function formatMoney(amount: number, currency: string): string {
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount); }
  catch { return `${currency} ${amount}`; }
}

type ArtworkUpdateInput = Partial<Pick<Artwork, "title" | "description" | "medium" | "price" | "widthCm" | "heightCm" | "year" | "currency" | "orientation" | "dominantColors" | "style" | "imageUrl" | "packageWeightGrams" | "shippingMethod" | "flatRateAmount">> & Provenance;

/**
 * The row-level "resubmitted after edit" signal (createdAt !== updatedAt)
 * says THAT something changed but not what — easy to forget the substance
 * if an admin doesn't review it right away. This builds a field-level diff
 * against the pre-update row so the queue can show it verbatim instead.
 * Only fields the artist actually included in this PATCH are considered,
 * and only kept if the formatted value truly differs (re-sending the same
 * price/description as a no-op edit shouldn't show up as a change).
 */
function buildArtworkChanges(current: Artwork, input: ArtworkUpdateInput): ArtworkChange[] {
  const changes: ArtworkChange[] = [];
  const push = (field: string, label: string, from: string, to: string) => { if (from !== to) changes.push({ field, label, from, to }); };

  if (input.title !== undefined) push("title", "Title", current.title, input.title);
  if (input.description !== undefined) push("description", "Description", current.description || "—", input.description || "—");
  if (input.medium !== undefined) push("medium", "Medium", current.medium, input.medium);
  if (input.price !== undefined) push("price", "Price", formatMoney(current.price, current.currency), formatMoney(input.price, input.currency ?? current.currency));
  if (input.widthCm !== undefined || input.heightCm !== undefined) {
    push("dimensions", "Dimensions", `${current.widthCm} × ${current.heightCm} cm`, `${input.widthCm ?? current.widthCm} × ${input.heightCm ?? current.heightCm} cm`);
  }
  if (input.year !== undefined) push("year", "Year", String(current.year), String(input.year));
  if (input.orientation !== undefined) push("orientation", "Orientation", current.orientation, input.orientation);
  if (input.style !== undefined) push("style", "Style", current.style.join(", ") || "—", input.style.join(", ") || "—");
  if (input.dominantColors !== undefined) push("dominantColors", "Colors", current.dominantColors.join(", ") || "—", input.dominantColors.join(", ") || "—");
  if (input.imageUrl !== undefined) push("imageUrl", "Photo", "Previous photo", "New photo");
  if (input.packageWeightGrams !== undefined) push("packageWeightGrams", "Package weight", current.packageWeightGrams ? `${current.packageWeightGrams} g` : "—", input.packageWeightGrams ? `${input.packageWeightGrams} g` : "—");
  if (input.shippingMethod !== undefined) push("shippingMethod", "Shipping method", current.shippingMethod, input.shippingMethod);
  if (input.flatRateAmount !== undefined) push("flatRateAmount", "Flat rate", current.flatRateAmount ? formatMoney(current.flatRateAmount, current.currency) : "—", input.flatRateAmount ? formatMoney(input.flatRateAmount, input.currency ?? current.currency) : "—");
  return changes;
}

export async function updatePersistedArtwork(id: string, input: ArtworkUpdateInput, correlationId: string): Promise<Artwork | null> {
  const current = await findPersistedArtwork(id);
  if (!current) return null;
  const nextTitle = input.title ?? current.title;
  const changes = buildArtworkChanges(current, input);
  // New image => the Gateway sent fresh detector results for it, and any earlier admin verdict about the old image no longer applies.
  const imageChanged = input.imageUrl !== undefined && input.imageUrl !== current.imageUrl;
  const currentMethod = current.creationMethod ?? "human";
  const nextMethod = input.creationMethod ?? currentMethod;
  const keepVerdict = !imageChanged && nextMethod === currentMethod && ["cleared", "disputed", "confirmed_ai"].includes(current.aiDetectionStatus ?? "none");
  const nextMetadataHit = imageChanged ? input.aiMetadataHit ?? false : current.aiMetadataHit ?? false;
  const nextScore = imageChanged ? input.aiScore : current.aiScore;
  const nextAiModel = imageChanged ? input.aiModel : current.aiModel;
  const nextPrompt = input.aiPrompt ?? current.aiPrompt;
  const nextPromptScore = imageChanged || input.aiPrompt !== undefined ? input.aiPromptScore : current.aiPromptScore;
  // A new picture is looked up by its hash like a new upload (excluding this very artwork).
  const duplicate = imageChanged ? await duplicateOutcome(input.phash, current.artistId, id) : {};
  const nextAiStatus: AiDetectionStatus = keepVerdict
    ? current.aiDetectionStatus ?? "none"
    : inheritedStatus(nextMethod, duplicate)
      ?? decideAiDetection({ creationMethod: nextMethod, metadataHit: nextMetadataHit, score: nextScore, promptScore: nextPromptScore, ...aiThresholds() });
  const aiOnly = nextMethod === "ai_generated";
  await transaction(async (client) => {
    // Re-submitting for review clears the prior decision (note/reviewer/
    // timestamp) from the projection — a fresh pending row must not display
    // a rejection reason left over from before this edit as if it belonged
    // to the new submission. The decision itself stays intact in
    // Verification's own audit trail (verification.artwork_verifications),
    // this only clears the projection's copy. pending_changes is the diff
    // an admin sees until the next review decision clears it (see
    // updatePersistedArtworkVerification).
    await client.query(
      `update artist_artwork.artworks set title = $2, description = $3, medium = $4, price = $5, width_cm = $6, height_cm = $7, creation_year = $8, currency = $9, orientation = $10, dominant_colors = $11::jsonb, styles = $12::jsonb, package_weight_grams = $13, shipping_method = $14, flat_rate_amount = $15, verification_status = 'pending', verification_note = null, reviewed_by = null, reviewed_at = null, pending_changes = $16::jsonb, creation_method = $17, ai_tool = $18, ai_prompt = $19, ai_metadata_hit = $20, ai_score = $21, ai_model = $22, ai_prompt_score = $23, ai_detection_status = $24, phash = case when $25::bigint is null then phash else $25::bigint end, updated_at = now() where id::text = $1`,
      [id, nextTitle, input.description ?? current.description ?? null, input.medium ?? current.medium, aiOnly ? 0 : input.price ?? current.price, input.widthCm ?? current.widthCm, input.heightCm ?? current.heightCm, input.year ?? current.year, input.currency ?? current.currency, input.orientation ?? current.orientation, JSON.stringify(input.dominantColors ?? current.dominantColors), JSON.stringify(input.style ?? current.style), aiOnly ? null : input.packageWeightGrams ?? current.packageWeightGrams ?? null, aiOnly ? "calculated" : input.shippingMethod ?? current.shippingMethod, aiOnly ? null : input.flatRateAmount ?? current.flatRateAmount ?? null, JSON.stringify(changes),
        nextMethod, input.aiTool ?? current.aiTool ?? null, nextPrompt ?? null, nextMetadataHit, nextScore ?? null, nextAiModel ?? null, nextPromptScore ?? null, nextAiStatus, imageChanged ? input.phash ?? null : null],
    );
    // The label can flip on an edit (new image detected, method changed): tell the shop and the AI exhibitions.
    if (isAiLabelled({ creationMethod: nextMethod, aiMetadataHit: nextMetadataHit, aiDetectionStatus: nextAiStatus }) !== isAiLabelled(current) || nextAiStatus !== (current.aiDetectionStatus ?? "none")) {
      await emitAiStatusChanged(client, { id, artistId: current.artistId, creationMethod: nextMethod, aiMetadataHit: nextMetadataHit, aiDetectionStatus: nextAiStatus }, correlationId);
    }
    // The primary image row always exists (createPersistedArtwork inserts
    // exactly one, and nothing else deletes it), so this is a plain update
    // rather than an upsert.
    if (input.imageUrl && input.imageUrl !== current.imageUrl) {
      await client.query(
        `update artist_artwork.artwork_images set image_url = $2 where artwork_id = $1::uuid and is_primary = true`,
        [id, input.imageUrl],
      );
    }
    // The reset above silently pulls a live listing back into the review
    // queue with nothing to alert Admin — this event is what Admin's
    // notification feed consumes to surface it (see admin-repository.ts).
    await writeOutboxEvent(client, SCHEMA, {
      type: "ArtworkResubmitted",
      aggregateId: id,
      correlationId,
      payload: { artworkId: id, artistId: current.artistId, title: nextTitle, artistName: current.artist, changedFieldsCount: changes.length },
    });
  });
  const updated = await findPersistedArtwork(id);
  if (updated) reportPossibleCopy(duplicate, updated);
  return updated;
}

export async function findPersistedArtwork(id: string, client?: PoolClient): Promise<Artwork | null> {
  const rows = await query<ArtworkRow>(`${artworkSql} where a.id::text = $1`, [id], client);
  return rows[0] ? mapArtwork(rows[0]) : null;
}

/**
 * Idempotent: called every time an artist-role account syncs (signup and
 * every subsequent login), so a repeat call for an already-provisioned
 * account must be a safe no-op rather than erroring or duplicating a row.
 */
const artistColumns = `id::text, user_id::text, display_name, location, nationality, bio, verification_status, image_url, portfolio_url, verification_note, reviewed_by::text, reviewed_at::text, resubmission_message, resubmitted_at::text, suspended, origin_postal_code, origin_country, origin_phone, origin_email, origin_state`;

/** `created` is true only for the call that made the profile (xmax is 0 on a fresh row), so the admin is told once per signup. */
export async function ensureArtistProfile(userId: string, displayName: string): Promise<{ artist: Artist; created: boolean }> {
  const rows = await query<ArtistRow & { inserted: boolean }>(
    `insert into artist_artwork.artist_profiles (user_id, display_name)
     values ($1::uuid, $2)
     on conflict (user_id) where user_id is not null do update set updated_at = now()
     returning ${artistColumns}, (xmax = 0) as inserted`,
    [userId, displayName],
  );
  return { artist: mapArtist(rows[0]), created: rows[0].inserted };
}

export async function listPersistedArtists(options: { includeAllStatuses?: boolean } = {}): Promise<Artist[]> {
  return (await query<ArtistRow>(`select ${artistColumns} from artist_artwork.artist_profiles ${publicArtistWhere(options)}`)).map(mapArtist);
}

export async function findPersistedArtist(id: string, client?: PoolClient): Promise<Artist | null> {
  const rows = await query<ArtistRow>(`select ${artistColumns} from artist_artwork.artist_profiles where id::text = $1`, [id], client);
  return rows[0] ? mapArtist(rows[0]) : null;
}

/**
 * Self-service profile edit (name/bio/portfolio/avatar) - distinct from
 * updatePersistedArtistVerification below, which is the admin-only review
 * action. Doesn't touch verification_status: unlike an artwork edit, a
 * cosmetic profile change isn't a new submission that needs re-review.
 *
 * display_name is included here (not just bio/portfolio/image) because it
 * was previously only ever set once, on profile creation - editing "Full
 * name" in account settings changed account.users.full_name but never
 * reached this row, so a renamed artist's artworks/search results kept
 * showing their old name forever (not a sync-delay bug, the rename just
 * never happened here at all).
 */
export async function updatePersistedArtistProfile(id: string, input: { displayName?: string; bio?: string; portfolioUrl?: string; imageUrl?: string; originPostalCode?: string; originCountry?: string; originPhone?: string; originEmail?: string; originState?: string }, correlationId: string): Promise<Artist | null> {
  return transaction(async (client) => {
    const locked = await query<ArtistRow>(`select ${artistColumns} from artist_artwork.artist_profiles where id::text = $1 for update`, [id], client);
    const current = locked[0] ? mapArtist(locked[0]) : null;
    if (!current) return null;
    const updated = await query<ArtistRow & { updated_at: string }>(
      `update artist_artwork.artist_profiles set display_name = $2, bio = $3, portfolio_url = $4, image_url = $5, origin_postal_code = $6, origin_country = $7, origin_phone = $8, origin_email = $9, origin_state = $10, updated_at = now() where id::text = $1 returning ${artistColumns}, updated_at::text`,
      [id, input.displayName ?? current.displayName, input.bio ?? current.bio ?? null, input.portfolioUrl ?? current.portfolioUrl ?? null, input.imageUrl ?? current.imageUrl ?? null, input.originPostalCode ?? current.originPostalCode ?? null, input.originCountry ?? current.originCountry ?? null, input.originPhone ?? current.originPhone ?? null, input.originEmail ?? current.originEmail ?? null, input.originState ?? current.originState ?? null],
      client,
    );
    const row = updated[0];
    const artist = mapArtist(row);
    if (artist.userId && (artist.displayName !== current.displayName || artist.imageUrl !== current.imageUrl)) {
      await writeOutboxEvent(client, SCHEMA, {
        type: "ArtistProfileUpdated", aggregateId: id, correlationId,
        payload: { artistId: id, userId: artist.userId, displayName: artist.displayName,
          ...(artist.imageUrl ? { imageUrl: artist.imageUrl } : {}), profileVersion: new Date(row.updated_at).toISOString() },
      });
    }
    return artist;
  });
}

/**
 * Looks up the artist profile owned by an Account user id. This is the only
 * legitimate way for other services (Account, in particular) to learn
 * whether a user has an artist profile — no other service may query
 * artist_artwork.artist_profiles directly.
 */
export async function findPersistedArtistByUserId(userId: string): Promise<Artist | null> {
  const rows = await query<ArtistRow>(
    `select ${artistColumns} from artist_artwork.artist_profiles where user_id::text = $1`,
    [userId],
  );
  return rows[0] ? mapArtist(rows[0]) : null;
}

/**
 * `emitEvent` defaults to true for the HTTP PATCH route (notifies Catalog
 * as before). The event-driven consumer path (server.ts's
 * handleVerificationEvent) passes `false`: Verification's own
 * ArtworkVerified.v1/ArtistVerified.v1 is already published to the same
 * "artwork.verified"/"artist.verified" routing keys Catalog listens on, so
 * this service re-publishing under the identical type/routing key would
 * be redelivered to its *own* consumer (same routing key, same exchange)
 * and reprocessed forever — confirmed live: a single verification review
 * produced 50+ self-triggered re-emissions in under a minute before this
 * flag was added. Catalog's existing 60s poll (runSync) is the
 * reconciliation fallback for the rare case where it processes this event
 * before this service's own consumer has applied the update.
 */
export async function updatePersistedArtworkVerification(
  id: string,
  input: { status: Artwork["verificationStatus"]; note?: string; reviewerId?: string },
  correlationId: string,
  options: { emitEvent?: boolean; client?: PoolClient } = {},
): Promise<Artwork | null> {
  const emitEvent = options.emitEvent ?? true;
  const updated = await transaction(async (client) => {
    const rows = await client.query<{ id: string }>(
      `update artist_artwork.artworks
       set verification_status = $2, verification_note = $3, reviewed_by = $4::uuid, reviewed_at = now(), pending_changes = null, updated_at = now()
       where id::text = $1 returning id::text`,
      [id, input.status, input.note ?? null, input.reviewerId ?? null],
    );
    if (!rows.rows[0]) return false;
    if (emitEvent) {
      await writeOutboxEvent(client, SCHEMA, {
        type: "ArtworkVerified",
        aggregateId: id,
        correlationId,
        payload: { artworkId: id, status: input.status, reviewerId: input.reviewerId, note: input.note },
      });
    }
    return true;
  }, options.client);
  if (!updated) return null;
  return findPersistedArtwork(id, options.client);
}

/** SQL twin of `isAiLabelled` (packages/contracts): the one rule for "on the AI side", used wherever the database must filter. */
const AI_LABELLED_SQL = `(ai_detection_status <> 'cleared' and (creation_method = 'ai_generated' or ai_metadata_hit or ai_detection_status in ('detected', 'disputed', 'confirmed_ai')))`;

export type AiStatusDecision = "disputed" | "confirmed_ai" | "cleared" | "clean";

/** Which current statuses each decision may follow: an artist disputes a detection, an admin settles it. */
const AI_DECISION_FROM: Record<AiStatusDecision, AiDetectionStatus[]> = {
  disputed: ["detected"],
  confirmed_ai: ["detected", "disputed"],
  cleared: ["detected", "disputed"],
  clean: ["prompt_mismatch"],
};

/**
 * Artist dispute / admin decision on an AI label. `cleared` means a human made it, so the declared method is
 * set back to human and the verdict sticks to this image. updated_at is left alone on purpose: the admin queue
 * reads "created_at != updated_at" as "edited after submission", which a label decision is not.
 */
export async function setPersistedAiStatus(
  id: string,
  input: { status: AiStatusDecision; reviewerId?: string },
  correlationId: string,
  options: { client?: PoolClient } = {},
): Promise<{ artwork: Artwork } | { error: "NOT_FOUND" | "INVALID_STATE" }> {
  const outcome = await transaction(async (client) => {
    const current = await client.query<{ ai_detection_status: AiDetectionStatus }>(`select ai_detection_status from artist_artwork.artworks where id::text = $1 for update`, [id]);
    if (!current.rows[0]) return "NOT_FOUND" as const;
    if (!AI_DECISION_FROM[input.status].includes(current.rows[0].ai_detection_status)) return "INVALID_STATE" as const;
    const decided = input.status !== "disputed";
    const rows = await client.query<{ artist_id: string; creation_method: CreationMethod; ai_metadata_hit: boolean }>(
      `update artist_artwork.artworks
       set ai_detection_status = $2::text,
           creation_method = case when $2::text = 'cleared' then 'human' else creation_method end,
           ai_metadata_hit = case when $2::text = 'cleared' then false else ai_metadata_hit end,
           ai_reviewed_by = case when $4::boolean then $3::uuid else ai_reviewed_by end,
           ai_reviewed_at = case when $4::boolean then now() else ai_reviewed_at end
       where id::text = $1 returning artist_id::text, creation_method, ai_metadata_hit`,
      [id, input.status, input.reviewerId ?? null, decided],
    );
    const row = rows.rows[0]!;
    await emitAiStatusChanged(client, { id, artistId: row.artist_id, creationMethod: row.creation_method, aiMetadataHit: row.ai_metadata_hit, aiDetectionStatus: input.status }, correlationId);
    return "OK" as const;
  }, options.client);
  if (outcome !== "OK") return { error: outcome };
  return { artwork: (await findPersistedArtwork(id, options.client))! };
}

/**
 * The works AI exhibitions may hang: verified, on the AI side (same rule as `isAiLabelled`, expressed in SQL so the
 * database does the filtering), not held for a prompt mismatch, from an unsuspended artist. `autoGalleryOnly`
 * additionally drops artists who opted out of the public AI gallery. Oldest first so placed works never shuffle.
 */
export async function listAiLabelledArtworks(options: { autoGalleryOnly?: boolean; scope?: "hangable" | "all" } = {}): Promise<Artwork[]> {
  // "all" is every AI-labelled work, hangable or not: regular exhibitions must drop all of them.
  if (options.scope === "all") {
    return (await query<ArtworkRow>(`${artworkSql} where ${AI_LABELLED_SQL} order by a.created_at asc, a.id asc`)).map(mapArtwork);
  }
  const optIn = options.autoGalleryOnly ? "and ap.ai_gallery_opt_in" : "";
  return (await query<ArtworkRow>(
    `${artworkSql}
     where a.verification_status = 'verified' and ap.suspended = false ${optIn}
       and a.ai_detection_status <> 'prompt_mismatch' and ${AI_LABELLED_SQL}
     order by a.created_at asc, a.id asc`,
  )).map(mapArtwork);
}

/**
 * A rejected artist sends the profile back for review: rejected -> pending with their message. The earlier rejection
 * reason stays so the admin reads both together. Row lock, so two clicks make one transition; any other status is refused.
 */
export async function resubmitPersistedArtist(id: string, message: string): Promise<{ artist: Artist } | { error: "NOT_FOUND" | "NOT_REJECTED" }> {
  return transaction(async (client) => {
    const locked = await query<ArtistRow>(`select ${artistColumns} from artist_artwork.artist_profiles where id::text = $1 for update`, [id], client);
    if (!locked[0]) return { error: "NOT_FOUND" as const };
    if (locked[0].verification_status !== "rejected") return { error: "NOT_REJECTED" as const };
    const updated = await query<ArtistRow>(
      `update artist_artwork.artist_profiles set verification_status = 'pending', resubmission_message = $2, resubmitted_at = now(), updated_at = now() where id::text = $1 returning ${artistColumns}`,
      [id, message],
      client,
    );
    return { artist: mapArtist(updated[0]!) };
  });
}

export async function updatePersistedArtistVerification(
  id: string,
  input: { status: Artist["verificationStatus"]; note?: string; reviewerId?: string },
  correlationId: string,
  options: { emitEvent?: boolean; client?: PoolClient } = {},
): Promise<Artist | null> {
  const emitEvent = options.emitEvent ?? true;
  const updated = await transaction(async (client) => {
    const rows = await client.query<{ id: string }>(
      `update artist_artwork.artist_profiles
       set verification_status = $2, verification_note = $3, reviewed_by = $4::uuid, reviewed_at = now(), resubmission_message = null, resubmitted_at = null, updated_at = now()
       where id::text = $1 returning id::text`,
      [id, input.status, input.note ?? null, input.reviewerId ?? null],
    );
    if (!rows.rows[0]) return false;
    if (emitEvent) {
      await writeOutboxEvent(client, SCHEMA, {
        type: "ArtistVerified",
        aggregateId: id,
        correlationId,
        payload: { artistId: id, status: input.status, reviewerId: input.reviewerId, note: input.note },
      });
    }
    return true;
  }, options.client);
  if (!updated) return null;
  return findPersistedArtist(id, options.client);
}

export interface Reservation {
  id: string;
  artworkId: string;
  status: "pending" | "committed" | "released" | "expired";
  expiresAt: string;
}

const RESERVATION_LEASE_MS = Number(process.env.RESERVATION_LEASE_MS ?? 15 * 60_000);

/**
 * Atomic available -> reserved, guarded the same way
 * updatePersistedAvailability always was (a conditional UPDATE only one
 * concurrent caller can match) plus a reservation row recording who holds
 * the lease and until when (MICROSERVICE_100_PLAN.md section 7.3).
 */
export async function reserveArtwork(artworkId: string, buyerId: string, correlationId: string): Promise<Reservation | null> {
  return transaction(async (client) => {
    // AI-labelled works are display-only: refuse a direct purchase even if a caller skips the shop.
    const artwork = await client.query<{ id: string }>(
      `update artist_artwork.artworks set availability = 'reserved', updated_at = now()
       where id::text = $1 and availability = 'available' and not ${AI_LABELLED_SQL} returning id::text`,
      [artworkId],
    );
    if (!artwork.rows[0]) return null;
    const expiresAt = new Date(Date.now() + RESERVATION_LEASE_MS).toISOString();
    const reservation = await client.query<{ id: string }>(
      `insert into artist_artwork.inventory_reservations (artwork_id, reserved_by, expires_at)
       values ($1::uuid, $2::uuid, $3) returning id::text`,
      [artworkId, buyerId, expiresAt],
    );
    await writeOutboxEvent(client, SCHEMA, {
      type: "ArtworkReserved",
      aggregateId: artworkId,
      correlationId,
      payload: { artworkId, reservationId: reservation.rows[0].id, expiresAt },
    });
    return { id: reservation.rows[0].id, artworkId, status: "pending", expiresAt };
  });
}

/** Atomic reserved -> sold, only for the matching, unexpired reservation. */
export async function commitReservation(reservationId: string, correlationId: string): Promise<boolean> {
  return transaction(async (client) => {
    const reservation = await client.query<{ artwork_id: string }>(
      `update artist_artwork.inventory_reservations set status = 'committed', updated_at = now()
       where id::text = $1 and status = 'pending' and expires_at > now() returning artwork_id::text`,
      [reservationId],
    );
    if (!reservation.rows[0]) {
      const completed = await client.query(`select id from artist_artwork.inventory_reservations where id::text = $1 and status = 'committed'`, [reservationId]);
      return completed.rows.length > 0;
    }
    const artworkId = reservation.rows[0].artwork_id;
    const artwork = await client.query<{ id: string }>(
      `update artist_artwork.artworks set availability = 'sold', updated_at = now()
       where id::text = $1 and availability = 'reserved' returning id::text`,
      [artworkId],
    );
    if (!artwork.rows[0]) throw new Error("Reservation inventory is inconsistent");
    await writeOutboxEvent(client, SCHEMA, { type: "ArtworkSold", aggregateId: artworkId, correlationId, payload: { artworkId } });
    return true;
  });
}

/** Release an uncommitted reservation back to available. Idempotent: releasing an already-released/committed/expired reservation is a no-op, not an error. */
export async function releaseReservation(reservationId: string, correlationId: string = randomUUID()): Promise<void> {
  await transaction(async (client) => {
    const reservation = await client.query<{ artwork_id: string }>(
      `update artist_artwork.inventory_reservations set status = 'released', updated_at = now()
       where id::text = $1 and status = 'pending' returning artwork_id::text`,
      [reservationId],
    );
    if (!reservation.rows[0]) return;
    await client.query(
      `update artist_artwork.artworks set availability = 'available', updated_at = now()
       where id::text = $1 and availability = 'reserved'`,
      [reservation.rows[0].artwork_id],
    );
    // Without this the catalog keeps showing "reserved" until its next full sync.
    await writeOutboxEvent(client, SCHEMA, { type: "ArtworkReleased", aggregateId: reservation.rows[0].artwork_id, correlationId, payload: { artworkId: reservation.rows[0].artwork_id, reservationId } });
  });
}

/**
 * Background sweep for reservations whose lease ran out without a
 * commit/release (e.g. the buyer's process crashed mid-checkout). Run on an
 * interval from server.ts, the same pattern as the outbox publisher.
 */
export async function releaseExpiredReservations(): Promise<number> {
  return transaction(async (client) => {
    const expired = await client.query<{ id: string; artwork_id: string }>(
      `update artist_artwork.inventory_reservations set status = 'expired', updated_at = now()
       where status = 'pending' and expires_at <= now()
       returning id::text, artwork_id::text`,
    );
    for (const row of expired.rows) {
      await client.query(
        `update artist_artwork.artworks set availability = 'available', updated_at = now()
         where id::text = $1 and availability = 'reserved'`,
        [row.artwork_id],
      );
      await writeOutboxEvent(client, SCHEMA, { type: "ArtworkReleased", aggregateId: row.artwork_id, correlationId: randomUUID(), payload: { artworkId: row.artwork_id, reservationId: row.id } });
    }
    return expired.rows.length;
  });
}

export async function updatePersistedAvailability(id: string, availability: Artwork["availability"], correlationId: string): Promise<boolean> {
  return transaction(async (client) => {
    const rows = await client.query<{ id: string }>(
      `update artist_artwork.artworks set availability = $2, updated_at = now()
       where id::text = $1 and ($2 <> 'sold' or availability = 'available') returning id::text`, [id, availability],
    );
    if (!rows.rows[0]) return false;
    if (availability === "sold") {
      await writeOutboxEvent(client, SCHEMA, {
        type: "ArtworkSold",
        aggregateId: id,
        correlationId,
        payload: { artworkId: id },
      });
    }
    return true;
  });
}

/** How many artworks (any verification status) each of these artists has; artists without any are absent. */
export async function countArtworksByArtist(artistIds: string[]): Promise<{ artistId: string; artworkCount: number }[]> {
  if (artistIds.length === 0) return [];
  const rows = await query<{ artist_id: string; count: string }>(
    `select artist_id::text, count(*)::text as count from artist_artwork.artworks where artist_id = any($1::uuid[]) group by artist_id`,
    [artistIds],
  );
  return rows.map((r) => ({ artistId: r.artist_id, artworkCount: Number(r.count) }));
}
