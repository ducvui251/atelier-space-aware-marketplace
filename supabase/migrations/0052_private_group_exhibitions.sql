-- Private group exhibitions: an artist hosts a small invite-only group room (up to 6 artists, host included).
alter table room_preview.exhibitions drop constraint exhibitions_exhibition_type_check;
alter table room_preview.exhibitions add constraint exhibitions_exhibition_type_check check (exhibition_type in ('individual', 'public', 'private'));

-- Public group rooms are still admin-made with a theme once opened. Private rooms are artist-made; a theme is optional.
alter table room_preview.exhibitions drop constraint public_exhibition_theme;
alter table room_preview.exhibitions add constraint public_exhibition_theme check (
  exhibition_type = 'individual'
  or (exhibition_type = 'public' and creator_type = 'admin' and
      ((status = 'draft' and first_published_at is null) or
       (total_slots > 0 and theme_style is not null and length(trim(theme_style)) > 0)))
  or (exhibition_type = 'private' and creator_type = 'artist' and
      ((status = 'draft' and first_published_at is null) or total_slots > 0))
);

alter table room_preview.exhibitions drop constraint artist_stage_group_only;
alter table room_preview.exhibitions add constraint artist_stage_group_only check (status <> 'artists' or exhibition_type in ('public', 'private'));

create or replace function room_preview.lock_public_exhibition_layout() returns trigger language plpgsql as $$
begin
  if old.exhibition_type in ('public', 'private') then
    if new.exhibition_type <> old.exhibition_type then raise exception 'Group exhibition type is immutable'; end if;
    if old.first_published_at is not null and
      row(new.room_template_id, new.theme_style, new.total_slots, new.scene_document, new.wall_segments, new.room_width, new.room_depth, new.wall_color)
      is distinct from row(old.room_template_id, old.theme_style, old.total_slots, old.scene_document, old.wall_segments, old.room_width, old.room_depth, old.wall_color)
    then raise exception 'Published group exhibition layout is immutable'; end if;
    if new.status <> old.status and not (
      (old.status='draft' and new.status in ('artists','published')) or
      (old.status='artists' and new.status in ('published','archived')) or
      (old.status='published' and new.status in ('artists','archived')) or
      (old.status='archived' and new.status in ('artists','published'))
    ) then raise exception 'Invalid group exhibition publication transition'; end if;
    if new.status in ('artists','published') then new.first_published_at := coalesce(old.first_published_at, now()); end if;
  end if;
  return new;
end $$;

create table room_preview.exhibition_members (
  exhibition_id uuid not null references room_preview.exhibitions(id) on delete cascade,
  artist_id uuid not null,
  status text not null check (status in ('invited', 'accepted', 'declined', 'removed', 'left')),
  invited_at timestamptz not null default now(),
  responded_at timestamptz,
  primary key (exhibition_id, artist_id)
);
create index exhibition_members_artist on room_preview.exhibition_members(artist_id, status);
alter table room_preview.exhibition_members enable row level security;
alter table room_preview.exhibition_members force row level security;
create policy exhibition_members_service on room_preview.exhibition_members for all to room_preview_service using (true) with check (true);
grant select, insert, update, delete on room_preview.exhibition_members to room_preview_service;
