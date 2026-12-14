alter table room_preview.exhibitions drop constraint public_exhibition_theme;
alter table room_preview.exhibitions add constraint public_exhibition_theme check (
  exhibition_type = 'individual'
  or (exhibition_type = 'public' and (fill_mode <> 'auto' or creator_type = 'admin') and
      ((status = 'draft' and first_published_at is null) or
       (total_slots > 0 and theme_style is not null and length(trim(theme_style)) > 0)))
  or (exhibition_type = 'private' and creator_type = 'artist' and
      ((status = 'draft' and first_published_at is null) or total_slots > 0))
);
