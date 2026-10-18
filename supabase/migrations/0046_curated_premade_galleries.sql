-- Publish original model collections separately from the blank room templates.
-- Reuse the existing curated museum exhibition's curator, without environment IDs.
with curator as (
  select creator_type, creator_id from room_preview.exhibitions
   where room_template_id = 'gallery-3-fitz-favourites'
     and exhibition_type = 'individual' and status = 'published'
     and scene_document->>'builtinArtworks' = 'true'
   order by created_at, id limit 1
), galleries(title, slug, template, description, width, depth, spawn_x, spawn_z) as (
  values
    ('The Picture Gallery', 'the-picture-gallery', 'the-picture-gallery',
     'Explore the original Hallwyl Museum picture gallery collection. Model: The Hallwyl Museum / Erik Lernestal, CC BY 4.0.', 7.4, 15.78, 1.5, 2.5),
    ('SBHS Art Gallery', 'sbhs-art-gallery', 'sbhs-art-gallery',
     'Explore the original artworks in the SBHS Art Gallery. Model: WV_ArtDev / WorldViz, CC BY-NC-ND 4.0.', 40.69, 29.31, 5.0, 5.0)
)
insert into room_preview.exhibitions as existing
  (title, slug, description, creator_type, creator_id, room_template_id,
   exhibition_type, status, first_published_at, scene_document)
select g.title, g.slug, g.description, c.creator_type, c.creator_id, g.template,
       'individual', 'published', now(),
       jsonb_build_object('version', 1, 'builtinArtworks', true, 'activeLevelId', 'ground-level',
         'walls', '[]'::jsonb, 'levels', jsonb_build_array(jsonb_build_object(
           'id', 'ground-level', 'name', 'Ground level', 'elevation', 0,
           'floor', jsonb_build_object('width', g.width, 'depth', g.depth))),
         'viewerSpawn', jsonb_build_object('levelId', 'ground-level',
           'position', jsonb_build_array(g.spawn_x, g.spawn_z), 'cameraYaw', 0))
  from galleries g cross join curator c
on conflict (slug) do update
   set scene_document = jsonb_set(coalesce(existing.scene_document, excluded.scene_document), '{builtinArtworks}', 'true'::jsonb),
       status = 'published', first_published_at = coalesce(existing.first_published_at, now()), updated_at = now()
 where existing.exhibition_type = 'individual'
   and existing.room_template_id = excluded.room_template_id;
