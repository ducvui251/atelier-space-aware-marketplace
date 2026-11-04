-- AI provenance: how an artwork was made, what the detector and prompt check
-- said, and the AI exhibitions that hang only such works.
-- Safe to re-run: every statement is guarded.

-- 1. Artwork provenance --------------------------------------------------
alter table artist_artwork.artworks add column if not exists creation_method varchar(20) not null default 'human';
alter table artist_artwork.artworks add column if not exists ai_tool varchar(100);
alter table artist_artwork.artworks add column if not exists ai_prompt text;
alter table artist_artwork.artworks add column if not exists ai_metadata_hit boolean not null default false;
alter table artist_artwork.artworks add column if not exists ai_score numeric(4,3);
alter table artist_artwork.artworks add column if not exists ai_model varchar(100);
alter table artist_artwork.artworks add column if not exists ai_prompt_score numeric(4,3);
alter table artist_artwork.artworks add column if not exists ai_detection_status varchar(20) not null default 'none';
alter table artist_artwork.artworks add column if not exists ai_reviewed_by uuid;
alter table artist_artwork.artworks add column if not exists ai_reviewed_at timestamptz;
alter table artist_artwork.artworks add column if not exists phash bigint;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'artworks_creation_method_check') then
    alter table artist_artwork.artworks add constraint artworks_creation_method_check
      check (creation_method in ('human', 'ai_generated', 'ai_assisted'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'artworks_ai_detection_status_check') then
    alter table artist_artwork.artworks add constraint artworks_ai_detection_status_check
      check (ai_detection_status in ('none', 'clean', 'detected', 'prompt_mismatch', 'disputed', 'confirmed_ai', 'cleared'));
  end if;
end $$;

-- "AI-labelled" (declared AI, metadata hit, or detected/confirmed) and never cleared by an admin.
-- Kept as one expression so the catalog, purchase guard and AI rooms all agree.
create index if not exists artworks_creation_method_idx on artist_artwork.artworks (creation_method);
create index if not exists artworks_ai_status_idx on artist_artwork.artworks (ai_detection_status);
create index if not exists artworks_phash_idx on artist_artwork.artworks (phash) where phash is not null;

-- 2. Artist setting: may the system auto-hang my AI works in public AI galleries.
alter table artist_artwork.artist_profiles add column if not exists ai_gallery_opt_in boolean not null default true;

-- 3. Exhibitions: regular vs AI, and who fills them.
alter table room_preview.exhibitions add column if not exists content_kind varchar(10) not null default 'regular';
alter table room_preview.exhibitions add column if not exists fill_mode varchar(12) not null default 'manual';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'exhibitions_content_kind_check') then
    alter table room_preview.exhibitions add constraint exhibitions_content_kind_check check (content_kind in ('regular', 'ai'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'exhibitions_fill_mode_check') then
    alter table room_preview.exhibitions add constraint exhibitions_fill_mode_check check (fill_mode in ('manual', 'open_call', 'auto'));
  end if;
end $$;

-- An exhibition cannot change from regular to AI (or back) once it has been published.
create or replace function room_preview.lock_exhibition_content_kind() returns trigger language plpgsql as $$
begin
  if new.content_kind is distinct from old.content_kind and old.first_published_at is not null then
    raise exception 'Exhibition content kind is locked after first publish';
  end if;
  return new;
end $$;

drop trigger if exists lock_exhibition_content_kind on room_preview.exhibitions;
create trigger lock_exhibition_content_kind before update on room_preview.exhibitions
  for each row execute function room_preview.lock_exhibition_content_kind();

create index if not exists exhibitions_ai_auto_idx on room_preview.exhibitions (content_kind, fill_mode) where content_kind = 'ai';

-- 4. Complaints: an artist's dispute of an AI label is a complaint of its own kind.
alter table admin.complaints add column if not exists kind varchar(30) not null default 'report';
alter table admin.complaints add column if not exists ai_score numeric(4,3);
alter table admin.complaints add column if not exists ai_model varchar(100);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'complaints_kind_check') then
    alter table admin.complaints add constraint complaints_kind_check check (kind in ('report', 'ai_flag_dispute'));
  end if;
end $$;

-- 5. Room Preview now consumes ArtworkAiStatusChanged to keep AI exhibitions in step with labels.
create table if not exists room_preview.processed_events (
  event_id uuid primary key,
  event_type varchar(100) not null,
  processed_at timestamptz not null default now()
);
alter table room_preview.processed_events enable row level security;
alter table room_preview.processed_events force row level security;
drop policy if exists room_preview_events_service on room_preview.processed_events;
create policy room_preview_events_service on room_preview.processed_events for all to room_preview_service using (true) with check (true);
grant select, insert, update, delete on room_preview.processed_events to room_preview_service;

-- 6. The admin's switches for the automatically filled AI galleries (one row).
create table if not exists room_preview.ai_gallery_settings (
  id smallint primary key default 1 check (id = 1),
  auto_create boolean not null default true,
  template_id varchar(100),
  updated_at timestamptz not null default now()
);
insert into room_preview.ai_gallery_settings (id) values (1) on conflict (id) do nothing;
alter table room_preview.ai_gallery_settings enable row level security;
alter table room_preview.ai_gallery_settings force row level security;
drop policy if exists ai_gallery_settings_service on room_preview.ai_gallery_settings;
create policy ai_gallery_settings_service on room_preview.ai_gallery_settings for all to room_preview_service using (true) with check (true);
grant select, insert, update on room_preview.ai_gallery_settings to room_preview_service;
