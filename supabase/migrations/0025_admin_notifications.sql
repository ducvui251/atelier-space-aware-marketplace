-- Admin notification feed: individual, timestamped, readable/unreadable
-- rows for the header bell, replacing the aggregate-only "Artworks pending
-- review" stat card as the only signal Admin had (checked on page load
-- only, no way to tell a specific submission apart from another). Populated
-- by admin-service's event consumer (artwork.published, artwork.resubmitted
-- — see packages/contracts/src/events.ts and admin-repository.ts) plus a
-- same-request insert when Admin creates its own complaint row (no event
-- round-trip needed for a service notifying itself about its own table).

create table if not exists admin.notifications (
  id uuid primary key default gen_random_uuid(),
  type varchar(40) not null,
  title text not null,
  body text,
  link varchar(300),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_created_at_idx on admin.notifications (created_at desc);
create index if not exists notifications_unread_idx on admin.notifications (read_at) where read_at is null;

alter table admin.notifications enable row level security;
alter table admin.notifications force row level security;
drop policy if exists notifications_owning_service_only on admin.notifications;
create policy notifications_owning_service_only on admin.notifications for all to admin_service using (true) with check (true);
