-- Storefront background music: a small library of admin-uploaded tracks (files live in the web-gateway's
-- site-music volume as <id>.mp3), the track chosen for the whole storefront, and an optional track per exhibition.
-- No foreign keys: a track that is gone (or lives in another service's schema) simply falls back to the homepage track.

create table if not exists admin.music_tracks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  size_bytes integer not null check (size_bytes > 0),
  created_by text not null,
  created_at timestamptz not null default now()
);

alter table admin.site_settings add column if not exists home_music_track_id uuid;
alter table room_preview.exhibitions add column if not exists music_track_id uuid;

alter table admin.music_tracks enable row level security;
alter table admin.music_tracks force row level security;
drop policy if exists music_tracks_owning_service_only on admin.music_tracks;
create policy music_tracks_owning_service_only on admin.music_tracks for all to admin_service using (true) with check (true);

grant select, insert, update, delete on admin.music_tracks to admin_service;
