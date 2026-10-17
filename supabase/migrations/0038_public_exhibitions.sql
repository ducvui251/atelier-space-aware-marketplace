alter table room_preview.exhibitions
  add column exhibition_type text not null default 'individual' check (exhibition_type in ('individual', 'public')),
  add column theme_style text,
  add column total_slots integer not null default 0,
  add column first_published_at timestamptz,
  add constraint public_exhibition_theme check (exhibition_type <> 'public' or (creator_type = 'admin' and theme_style is not null and length(trim(theme_style)) > 0 and total_slots > 0));

alter table room_preview.exhibition_placements add column contributor_id uuid;
create unique index public_exhibition_slot on room_preview.exhibition_placements(exhibition_id, wall_id) where contributor_id is not null;
create unique index public_exhibition_artwork on room_preview.exhibition_placements(exhibition_id, artwork_id) where contributor_id is not null;

create table room_preview.exhibition_removals (
  id uuid primary key default gen_random_uuid(),
  exhibition_id uuid not null references room_preview.exhibitions(id) on delete cascade,
  slot_id text not null,
  artwork_id uuid not null,
  artist_id uuid not null,
  admin_id uuid not null,
  reason_code text not null check (reason_code in ('UNSUITABLE_POSITION', 'UNSUITABLE_ARTWORK')),
  note text,
  created_at timestamptz not null default now()
);
create index exhibition_removal_blocks on room_preview.exhibition_removals(exhibition_id, artwork_id);

create table room_preview.event_outbox (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  event_version text not null default 'v1',
  aggregate_id uuid not null,
  correlation_id uuid not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  attempts integer not null default 0,
  last_error text
);

alter table room_preview.exhibition_removals enable row level security;
alter table room_preview.exhibition_removals force row level security;
create policy exhibition_removals_service on room_preview.exhibition_removals for all to room_preview_service using (true) with check (true);
alter table room_preview.event_outbox enable row level security;
alter table room_preview.event_outbox force row level security;
create policy exhibition_outbox_service on room_preview.event_outbox for all to room_preview_service using (true) with check (true);
grant select, insert on room_preview.exhibition_removals to room_preview_service;
grant select, insert, update, delete on room_preview.event_outbox to room_preview_service;

create function room_preview.lock_public_exhibition_layout() returns trigger language plpgsql as $$
begin
  if old.exhibition_type = 'public' then
    if new.exhibition_type <> old.exhibition_type then raise exception 'Public exhibition type is immutable'; end if;
    if old.first_published_at is not null and
      row(new.room_template_id, new.theme_style, new.total_slots, new.scene_document, new.wall_segments, new.room_width, new.room_depth, new.wall_color)
      is distinct from row(old.room_template_id, old.theme_style, old.total_slots, old.scene_document, old.wall_segments, old.room_width, old.room_depth, old.wall_color)
    then raise exception 'Published public exhibition layout is immutable'; end if;
    if new.status = 'published' then new.first_published_at := coalesce(old.first_published_at, now()); end if;
  end if;
  return new;
end $$;
create trigger public_exhibition_layout before update on room_preview.exhibitions for each row execute function room_preview.lock_public_exhibition_layout();

create table recommendation.processed_events (
  event_id uuid primary key,
  event_type varchar(100) not null,
  processed_at timestamptz not null default now()
);
alter table recommendation.processed_events enable row level security;
alter table recommendation.processed_events force row level security;
create policy recommendation_events_service on recommendation.processed_events for all to recommendation_service using (true) with check (true);
grant select, insert, update, delete on recommendation.processed_events to recommendation_service;
