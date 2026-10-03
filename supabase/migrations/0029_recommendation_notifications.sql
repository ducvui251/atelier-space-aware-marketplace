-- In-app notifications for artists and buyers, driven by the follow feature:
--   * artist: "X started following you"
--   * buyer:  "<artist> published a new artwork" (for every follower)
-- recipient_id is the artist id (kind 'artist') or the buyer's auth user id
-- (kind 'buyer'). dedupe_key makes repeat deliveries (event retries, follow /
-- unfollow / follow again) collapse into one row.
create table if not exists recommendation.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_kind varchar(10) not null check (recipient_kind in ('artist', 'buyer')),
  recipient_id uuid not null,
  type varchar(40) not null,
  data jsonb not null default '{}'::jsonb,
  dedupe_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (recipient_kind, recipient_id, type, dedupe_key)
);

create index if not exists notifications_recipient_idx
  on recommendation.notifications (recipient_kind, recipient_id, created_at desc);

alter table recommendation.notifications enable row level security;
alter table recommendation.notifications force row level security;
drop policy if exists notifications_owning_service_only on recommendation.notifications;
create policy notifications_owning_service_only
  on recommendation.notifications
  for all to recommendation_service
  using (true) with check (true);

grant select, insert, update, delete on recommendation.notifications to recommendation_service;
