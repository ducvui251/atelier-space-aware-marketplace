-- Support artist-scoped counts and stable pagination without scanning the catalog.
create index if not exists artworks_artist_created_idx
  on artist_artwork.artworks (artist_id, created_at desc, id desc);
