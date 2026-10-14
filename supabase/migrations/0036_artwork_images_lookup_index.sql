-- The catalog query picks each artwork's image with `where artwork_id = $1 order by is_primary desc, created_at limit 1`.
-- The only artwork_id index is partial (where is_primary), so that lookup scanned the whole table once per artwork.
create index if not exists artwork_images_artwork_lookup_idx
  on artist_artwork.artwork_images (artwork_id, is_primary desc, created_at);
