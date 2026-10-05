-- Admin Config tab: one storewide scheduled sale (owned by artist-artwork-service,
-- the owner of prices) and one announcement bar (owned by admin-service).
-- Both are single-row tables (id = 1). The sale never rewrites artworks.price;
-- the discount is applied when prices are read (see packages/contracts pricing.ts).

create table if not exists artist_artwork.pricing_settings (
  id smallint primary key check (id = 1),
  discount_percent numeric(5, 2) not null default 10 check (discount_percent between 1 and 90),
  starts_at timestamptz,
  ends_at timestamptz,
  enabled boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now()
);
insert into artist_artwork.pricing_settings (id) values (1) on conflict (id) do nothing;

create table if not exists artist_artwork.pricing_audit (
  id uuid primary key default gen_random_uuid(),
  actor text not null,
  before jsonb,
  after jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists pricing_audit_created_at_idx on artist_artwork.pricing_audit (created_at desc);

create table if not exists admin.site_settings (
  id smallint primary key check (id = 1),
  banner_text text not null default '' check (char_length(banner_text) <= 140),
  banner_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into admin.site_settings (id) values (1) on conflict (id) do nothing;

alter table artist_artwork.pricing_settings enable row level security;
alter table artist_artwork.pricing_settings force row level security;
drop policy if exists pricing_settings_owning_service_only on artist_artwork.pricing_settings;
create policy pricing_settings_owning_service_only on artist_artwork.pricing_settings for all to artist_artwork_service using (true) with check (true);

alter table artist_artwork.pricing_audit enable row level security;
alter table artist_artwork.pricing_audit force row level security;
drop policy if exists pricing_audit_owning_service_only on artist_artwork.pricing_audit;
create policy pricing_audit_owning_service_only on artist_artwork.pricing_audit for all to artist_artwork_service using (true) with check (true);

alter table admin.site_settings enable row level security;
alter table admin.site_settings force row level security;
drop policy if exists site_settings_owning_service_only on admin.site_settings;
create policy site_settings_owning_service_only on admin.site_settings for all to admin_service using (true) with check (true);

grant select, insert, update, delete on artist_artwork.pricing_settings to artist_artwork_service;
grant select, insert, update, delete on artist_artwork.pricing_audit to artist_artwork_service;
grant select, insert, update, delete on admin.site_settings to admin_service;
