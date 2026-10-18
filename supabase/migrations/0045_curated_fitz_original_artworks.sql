-- Retain the original museum collection in the existing curated exhibition.
-- New Fitz rooms omit this opt-in and use neutral placeholders by default.
-- Never opt group exhibitions into original museum artwork content.
update room_preview.exhibitions
   set scene_document = jsonb_set(scene_document, '{builtinArtworks}', 'true'::jsonb),
       updated_at = now()
 where room_template_id = 'gallery-3-fitz-favourites'
   and (slug = 'fitzs-favourite' or (title = 'Fitz''s Favourite' and status = 'published'))
   and exhibition_type = 'individual'
   and scene_document is not null;
