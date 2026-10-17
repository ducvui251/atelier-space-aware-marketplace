-- Group exhibitions enter the editor as drafts before a theme is chosen.
alter table room_preview.exhibitions
  drop constraint public_exhibition_theme,
  add constraint public_exhibition_theme check (
    exhibition_type <> 'public' or (
      creator_type = 'admin' and total_slots > 0 and
      ((status = 'draft' and first_published_at is null) or
       (theme_style is not null and length(trim(theme_style)) > 0))
    )
  );
