alter table room_preview.exhibitions drop constraint exhibitions_status_check;
alter table room_preview.exhibitions add constraint exhibitions_status_check check (status in ('draft','artists','published','archived'));
alter table room_preview.exhibitions add constraint artist_stage_group_only check (status <> 'artists' or exhibition_type = 'public');

create or replace function room_preview.lock_public_exhibition_layout() returns trigger language plpgsql as $$
begin
  if old.exhibition_type = 'public' then
    if new.exhibition_type <> old.exhibition_type then raise exception 'Group exhibition type is immutable'; end if;
    if old.first_published_at is not null and
      row(new.room_template_id, new.theme_style, new.total_slots, new.scene_document, new.wall_segments, new.room_width, new.room_depth, new.wall_color)
      is distinct from row(old.room_template_id, old.theme_style, old.total_slots, old.scene_document, old.wall_segments, old.room_width, old.room_depth, old.wall_color)
    then raise exception 'Published public exhibition layout is immutable'; end if;
    if new.status <> old.status and not (
      (old.status='draft' and new.status='artists') or
      (old.status='artists' and new.status in ('published','archived')) or
      (old.status='published' and new.status='archived') or
      (old.status='archived' and new.status='published')
    ) then raise exception 'Invalid group exhibition publication transition'; end if;
    if new.status in ('artists','published') then new.first_published_at := coalesce(old.first_published_at, now()); end if;
  end if;
  return new;
end $$;
