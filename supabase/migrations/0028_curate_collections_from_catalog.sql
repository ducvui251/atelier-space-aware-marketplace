-- Replace the 4 placeholder collections (1-3 hand-picked items each, no
-- detail page to view them on) with collections curated from the real
-- catalog: verified, available artworks grouped by their actual style tag,
-- format, or price — data that's already populated across the ~4,600
-- imported artworks, unlike dominant_colors (populated on ~13 rows only).
delete from catalog_discovery.collection_items;
delete from catalog_discovery.collections;

insert into catalog_discovery.collections (id, slug, title, description, image_url, sort_order) values
  ('00000000-0000-4000-9000-000000000001', 'oil-painting-icons', 'Oil Painting Icons',
   'Centuries of oil on canvas and wood, from old-master glazing to modern impasto — the medium''s defining works, together in one place.',
   '', 1),
  ('00000000-0000-4000-9000-000000000002', 'ink-and-gold-asian-masters', 'Ink & Gold: Asian Masters',
   'Hanging scrolls, gold-ground panels, and brushwork spanning centuries of ink and gilded tradition.',
   '', 2),
  ('00000000-0000-4000-9000-000000000003', 'tempera-and-gold-ground', 'Tempera & Gold Ground',
   'Egg tempera on wood and gilded panels — the luminous, matte technique that defined devotional painting for a thousand years.',
   '', 3),
  ('00000000-0000-4000-9000-000000000004', 'works-on-paper', 'Watercolor & Works on Paper',
   'Watercolor, gouache, and drawing — lighter, more intimate mediums for collectors who want paper, not canvas.',
   '', 4),
  ('00000000-0000-4000-9000-000000000005', 'square-and-intimate', 'Square & Intimate',
   'Square-format pieces sized for a shelf, a hallway, or a gallery-wall grid — proportion as a design choice.',
   '', 5),
  ('00000000-0000-4000-9000-000000000006', 'under-300', 'Under $300',
   'Original and limited-edition work that proves a real collection doesn''t have to start expensive.',
   '', 6);

insert into catalog_discovery.collection_items (collection_id, artwork_id, sort_order)
select '00000000-0000-4000-9000-000000000001', id, row_number() over ()
from (
  select id from artist_artwork.artworks
  where verification_status = 'verified' and availability = 'available' and styles @> '["Oil Painting"]'
  order by random() limit 30
) picked;

insert into catalog_discovery.collection_items (collection_id, artwork_id, sort_order)
select '00000000-0000-4000-9000-000000000002', id, row_number() over ()
from (
  select id from artist_artwork.artworks
  where verification_status = 'verified' and availability = 'available'
    and (styles @> '["Ink Painting"]' or medium ilike '%scroll%' or medium ilike '%silk%')
  order by random() limit 30
) picked;

insert into catalog_discovery.collection_items (collection_id, artwork_id, sort_order)
select '00000000-0000-4000-9000-000000000003', id, row_number() over ()
from (
  select id from artist_artwork.artworks
  where verification_status = 'verified' and availability = 'available' and styles @> '["Tempera"]'
  order by random() limit 30
) picked;

insert into catalog_discovery.collection_items (collection_id, artwork_id, sort_order)
select '00000000-0000-4000-9000-000000000004', id, row_number() over ()
from (
  select id from artist_artwork.artworks
  where verification_status = 'verified' and availability = 'available'
    and (styles @> '["Watercolor"]' or styles @> '["Drawing"]' or styles @> '["Gouache"]' or styles @> '["Print"]')
  order by random() limit 30
) picked;

insert into catalog_discovery.collection_items (collection_id, artwork_id, sort_order)
select '00000000-0000-4000-9000-000000000005', id, row_number() over ()
from (
  select id from artist_artwork.artworks
  where verification_status = 'verified' and availability = 'available' and orientation = 'square'
  order by random() limit 30
) picked;

insert into catalog_discovery.collection_items (collection_id, artwork_id, sort_order)
select '00000000-0000-4000-9000-000000000006', id, row_number() over ()
from (
  select id from artist_artwork.artworks
  where verification_status = 'verified' and availability = 'available' and price < 300
  order by random() limit 30
) picked;

-- Cover image: the primary photo of that collection's first curated item.
update catalog_discovery.collections c
set image_url = sub.image_url
from (
  select distinct on (ci.collection_id) ci.collection_id, ai.image_url
  from catalog_discovery.collection_items ci
  join artist_artwork.artwork_images ai on ai.artwork_id = ci.artwork_id and ai.is_primary
  order by ci.collection_id, ci.sort_order
) sub
where sub.collection_id = c.id;
