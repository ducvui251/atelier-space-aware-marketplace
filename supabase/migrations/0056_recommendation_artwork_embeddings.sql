-- One image vector per artwork, for "looks like this" recommendations. image_url records which picture it was
-- computed from, so a replaced image is computed again. Safe to run twice.
create table if not exists recommendation.artwork_embeddings (
  artwork_id uuid primary key,
  image_url text not null,
  model text not null,
  embedding real[] not null,
  updated_at timestamptz not null default now()
);

alter table recommendation.artwork_embeddings enable row level security;
alter table recommendation.artwork_embeddings force row level security;
drop policy if exists artwork_embeddings_owning_service_only on recommendation.artwork_embeddings;
create policy artwork_embeddings_owning_service_only
  on recommendation.artwork_embeddings
  for all to recommendation_service
  using (true) with check (true);

grant select, insert, update, delete on recommendation.artwork_embeddings to recommendation_service;
