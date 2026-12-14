create table if not exists catalog_discovery.browse_artwork_order (
  artwork_id uuid primary key,
  position integer not null unique check (position > 0)
);

revoke insert, update, delete on catalog_discovery.browse_artwork_order from catalog_discovery_service;
grant select on catalog_discovery.browse_artwork_order to catalog_discovery_service;
