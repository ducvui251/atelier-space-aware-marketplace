-- Historical creators are catalog profiles, not login accounts.
alter table artist_artwork.artist_profiles alter column user_id drop not null;
alter table artist_artwork.artist_profiles add column source_key varchar(100) unique;
alter table artist_artwork.artist_profiles add constraint curated_artist_has_no_login
  check (source_key is null or user_id is null);
alter table artist_artwork.artworks add column source_key varchar(100) unique;
