import { query, transaction } from "@atelier/persistence";
import { NOTIFICATION_FEED_LIMIT } from "../notification-feed.ts";

/**
 * buyer_id stores the caller-supplied Supabase auth user id directly (same
 * convention as commerce.orders.buyer_id) — Recommendation does not join
 * account.users to resolve it.
 */
export async function getSignals(buyerId: string): Promise<{ savedArtworkIds: Set<string>; followedArtistIds: Set<string> }> {
  const saved = await query<{ artwork_id: string }>(
    `select artwork_id::text from recommendation.saved_artworks where buyer_id = $1::uuid`, [buyerId],
  );
  const followed = await query<{ artist_id: string }>(
    `select artist_id::text from recommendation.follows where buyer_id = $1::uuid`, [buyerId],
  );
  return { savedArtworkIds: new Set(saved.map((row) => row.artwork_id)), followedArtistIds: new Set(followed.map((row) => row.artist_id)) };
}

export async function listFollowedArtistIds(buyerId: string): Promise<string[]> {
  const rows = await query<{ artist_id: string }>(
    `select artist_id::text from recommendation.follows where buyer_id = $1::uuid order by created_at desc`, [buyerId],
  );
  return rows.map((row) => row.artist_id);
}

export async function listSavedArtworkIds(buyerId: string): Promise<string[]> {
  const rows = await query<{ artwork_id: string }>(
    `select artwork_id::text from recommendation.saved_artworks where buyer_id = $1::uuid order by created_at desc`, [buyerId],
  );
  return rows.map((row) => row.artwork_id);
}

export async function toggleSaved(buyerId: string, artworkId: string): Promise<boolean> {
  const existing = await query<{ id: string }>(
    `select id::text from recommendation.saved_artworks where buyer_id = $1::uuid and artwork_id = $2::uuid`, [buyerId, artworkId],
  );
  if (existing[0]) {
    await query(`delete from recommendation.saved_artworks where id = $1::uuid`, [existing[0].id]);
    return false;
  }
  await query(
    `insert into recommendation.saved_artworks (buyer_id, artwork_id) values ($1::uuid, $2::uuid)
     on conflict (buyer_id, artwork_id) do nothing`, [buyerId, artworkId],
  );
  return true;
}

/**
 * Writes a follow_events row alongside the follows toggle in the same
 * transaction, so unfollow (a hard delete of the follows row) doesn't
 * erase the ability to reconstruct historical follower counts — see
 * getArtistAudience below.
 */
export async function toggleFollow(buyerId: string, artistId: string): Promise<boolean> {
  return transaction(async (client) => {
    const existing = await client.query<{ id: string }>(
      `select id::text from recommendation.follows where buyer_id = $1::uuid and artist_id = $2::uuid`, [buyerId, artistId],
    );
    if (existing.rows[0]) {
      await client.query(`delete from recommendation.follows where id = $1::uuid`, [existing.rows[0].id]);
      await client.query(
        `insert into recommendation.follow_events (buyer_id, artist_id, event_type) values ($1::uuid, $2::uuid, 'unfollowed')`,
        [buyerId, artistId],
      );
      return false;
    }
    await client.query(
      `insert into recommendation.follows (buyer_id, artist_id) values ($1::uuid, $2::uuid)
       on conflict (buyer_id, artist_id) do nothing`, [buyerId, artistId],
    );
    await client.query(
      `insert into recommendation.follow_events (buyer_id, artist_id, event_type) values ($1::uuid, $2::uuid, 'followed')`,
      [buyerId, artistId],
    );
    // Tell the artist — once per follower per day, so follow/unfollow/follow can't spam them.
    await client.query(
      `insert into recommendation.notifications (recipient_kind, recipient_id, type, data, dedupe_key)
       values ('artist', $2::uuid, 'new_follower', jsonb_build_object('buyerId', $1::text), $1::text || '@' || current_date::text)
       on conflict do nothing`,
      [buyerId, artistId],
    );
    return true;
  });
}

/**
 * Audience metric (§4.7): total followers now, plus growth vs the same
 * length period immediately before it. Reconstructs the historical count
 * from follow_events (followed minus unfollowed events up to that point in
 * time) rather than from recommendation.follows, since unfollow deletes
 * that row — the current table can only ever answer "right now".
 */
export async function getArtistAudience(artistId: string, periodDays: number): Promise<{ totalFollowers: number; followersPreviousPeriod: number; growth: number }> {
  const periodStart = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString();
  const rows = await query<{ total_followers: string; followers_previous_period: string }>(
    `select
       (select count(*) from recommendation.follows where artist_id = $1::uuid)::text as total_followers,
       (
         (select count(*) from recommendation.follow_events where artist_id = $1::uuid and event_type = 'followed' and created_at <= $2::timestamptz)
         -
         (select count(*) from recommendation.follow_events where artist_id = $1::uuid and event_type = 'unfollowed' and created_at <= $2::timestamptz)
       )::text as followers_previous_period`,
    [artistId, periodStart],
  );
  const totalFollowers = Number(rows[0]?.total_followers ?? 0);
  const followersPreviousPeriod = Math.max(0, Number(rows[0]?.followers_previous_period ?? 0));
  return { totalFollowers, followersPreviousPeriod, growth: totalFollowers - followersPreviousPeriod };
}

/**
 * Per-artwork save counts for one artist's own artworks (§4.7's "Views và
 * Saves theo artwork"). Artist ownership is resolved over HTTP from
 * Artist & Artwork, same pattern as sourceArtworks() in server.ts —
 * Recommendation never reads artist_artwork.* directly.
 */
export async function getArtistArtworkSaves(artworkIds: string[]): Promise<{ artworkId: string; saves: number }[]> {
  if (artworkIds.length === 0) return [];
  const rows = await query<{ artwork_id: string; saves: string }>(
    `select artwork_id::text, count(*)::text as saves
     from recommendation.saved_artworks
     where artwork_id = any($1::uuid[])
     group by artwork_id`,
    [artworkIds],
  );
  return rows.map((row) => ({ artworkId: row.artwork_id, saves: Number(row.saves) }));
}

/**
 * Record one view for an artwork, visitor and UTC day. The composite primary
 * key is also the idempotency boundary for browser retries and React Strict
 * Mode's development effect replay.
 */
export async function recordArtworkView(input: { artworkId: string; viewedOn: string; viewerHash: string }): Promise<boolean> {
  const rows = await query<{ artwork_id: string }>(
    `insert into recommendation.artwork_views (artwork_id, viewed_on, viewer_hash)
     values ($1::uuid, $2::date, $3)
     on conflict (artwork_id, viewed_on, viewer_hash) do nothing
     returning artwork_id::text`,
    [input.artworkId, input.viewedOn, input.viewerHash],
  );
  return rows.length > 0;
}

/** The artworks (among `artworkIds`) viewed most recently in the range, with their view counts: at most `limit` rows. */
export async function getRecentlyViewedArtworks(
  artworkIds: string[],
  from: string,
  to: string,
  limit: number,
): Promise<{ artworkId: string; views: number; lastViewedAt: string }[]> {
  if (artworkIds.length === 0) return [];
  const rows = await query<{ artwork_id: string; views: string; last_viewed_at: string }>(
    `select artwork_id::text, count(*)::text as views, max(created_at)::text as last_viewed_at
     from recommendation.artwork_views
     where artwork_id = any($1::uuid[]) and viewed_on >= $2::date and viewed_on <= $3::date
     group by artwork_id
     order by max(created_at) desc, artwork_id
     limit $4`,
    [artworkIds, from, to, limit],
  );
  return rows.map((row) => ({ artworkId: row.artwork_id, views: Number(row.views), lastViewedAt: row.last_viewed_at }));
}

/** Total views and how many different artworks were viewed, over every artwork in `artworkIds` (not just the shown ones). */
export async function getArtworkViewTotals(artworkIds: string[], from: string, to: string): Promise<{ totalViews: number; viewedArtworks: number }> {
  if (artworkIds.length === 0) return { totalViews: 0, viewedArtworks: 0 };
  const rows = await query<{ total_views: string; viewed_artworks: string }>(
    `select count(*)::text as total_views, count(distinct artwork_id)::text as viewed_artworks
     from recommendation.artwork_views
     where artwork_id = any($1::uuid[]) and viewed_on >= $2::date and viewed_on <= $3::date`,
    [artworkIds, from, to],
  );
  return { totalViews: Number(rows[0]?.total_views ?? 0), viewedArtworks: Number(rows[0]?.viewed_artworks ?? 0) };
}

/** Catalogue-wide ranking of the most viewed artworks in the last `days` days
 * (public Home carousel). Ids only; the gateway resolves them through the
 * Artist & Artwork API. */
export async function getTopViewedArtworks(days: number, limit: number): Promise<{ artworkId: string; views: number }[]> {
  const rows = await query<{ artwork_id: string; views: string }>(
    `select artwork_id::text, count(*)::text as views
     from recommendation.artwork_views
     where viewed_on >= current_date - $1::int
     group by artwork_id
     order by count(*) desc, artwork_id
     limit $2`,
    [days, limit],
  );
  return rows.map((row) => ({ artworkId: row.artwork_id, views: Number(row.views) }));
}

/** Newest-first timestamps of the views recorded for one artwork. The viewer
 * hash is deliberately not selected. */
export async function getArtworkViewLog(artworkId: string, from: string, to: string, limit = 100) {
  const rows = await query<{ viewed_at: string; total: string }>(
    `select created_at::text as viewed_at, count(*) over ()::text as total
     from recommendation.artwork_views
     where artwork_id = $1::uuid and viewed_on >= $2::date and viewed_on <= $3::date
     order by created_at desc
     limit $4`,
    [artworkId, from, to, limit],
  );
  return { items: rows.map((r) => ({ viewedAt: r.viewed_at })), total: Number(rows[0]?.total ?? 0) };
}

/** Followers newest first (latest 100) plus how many followed inside [from, to]. */
export async function getArtistFollowers(artistId: string, from: string, to: string) {
  const rows = await query<{ buyer_id: string; followed_at: string; total: string; new_in_range: string }>(
    `select buyer_id::text, created_at::text as followed_at,
            count(*) over ()::text as total,
            (count(*) filter (where created_at >= $2::date and created_at < $3::date + interval '1 day') over ())::text as new_in_range
     from recommendation.follows
     where artist_id = $1::uuid
     order by created_at desc
     limit 100`,
    [artistId, from, to],
  );
  return {
    total: Number(rows[0]?.total ?? 0),
    newInRange: Number(rows[0]?.new_in_range ?? 0),
    items: rows.map((r) => ({ buyerId: r.buyer_id, followedAt: r.followed_at })),
  };
}

export async function listNotifications(recipientKind: string, recipientId: string, limit = NOTIFICATION_FEED_LIMIT) {
  const rows = await query<{ id: string; type: string; data: Record<string, unknown>; read_at: string | null; created_at: string }>(
    `select id::text, type, data, read_at::text, created_at::text
     from recommendation.notifications
     where recipient_kind = $1 and recipient_id = $2::uuid
     order by created_at desc limit $3`,
    [recipientKind, recipientId, limit],
  );
  return rows.map((r) => ({ id: r.id, type: r.type, data: r.data, readAt: r.read_at, createdAt: r.created_at }));
}

/** Without `id`, marks every unread notification of the recipient. */
export async function markNotificationsRead(recipientKind: string, recipientId: string, id?: string) {
  await query(
    `update recommendation.notifications set read_at = now()
     where recipient_kind = $1 and recipient_id = $2::uuid and read_at is null and ($3::uuid is null or id = $3::uuid)`,
    [recipientKind, recipientId, id ?? null],
  );
}

/** One notification per follower; the artwork id is the dedupe key so a replayed event adds nothing. */
export async function notifyFollowersOfArtwork(input: { artistId: string; artworkId: string; title: string; artistName: string }) {
  const rows = await query<{ id: string }>(
    `insert into recommendation.notifications (recipient_kind, recipient_id, type, data, dedupe_key)
     select 'buyer', f.buyer_id, 'new_artwork',
            jsonb_build_object('artworkId', $2::text, 'title', $3::text, 'artistName', $4::text, 'artistId', $1::text),
            $2::text
     from recommendation.follows f where f.artist_id = $1::uuid
     on conflict do nothing
     returning id::text`,
    [input.artistId, input.artworkId, input.title, input.artistName],
  );
  return rows.length;
}

/** One bell notification per complaint and outcome (dedupe key), so resolving twice never doubles it. True when a row was added. */
export async function notifyComplaintResolved(input: { reporterId: string; complaintId: string; orderId?: string | null; status: "resolved" | "rejected"; note?: string }): Promise<boolean> {
  const rows = await query<{ id: string }>(
    `insert into recommendation.notifications (recipient_kind, recipient_id, type, data, dedupe_key)
     values ('buyer', $1::uuid, 'complaint_resolved',
             jsonb_build_object('complaintId', $2::text, 'orderId', $3::text, 'status', $4::text, 'note', $5::text), $6::text)
     on conflict do nothing
     returning id::text`,
    [input.reporterId, input.complaintId, input.orderId ?? null, input.status, input.note ?? null, `${input.complaintId}:${input.status}`],
  );
  return rows.length > 0;
}
