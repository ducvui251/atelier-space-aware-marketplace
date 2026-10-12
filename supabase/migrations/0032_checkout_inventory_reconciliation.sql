-- Keep the intended external inventory action durable across a Commerce crash.
alter table commerce.checkout_sessions
  add column if not exists inventory_synced_at timestamptz,
  add column if not exists inventory_attempts integer not null default 0,
  add column if not exists inventory_error text;
create index if not exists checkout_inventory_pending_idx
  on commerce.checkout_sessions (created_at)
  where status <> 'open' and inventory_synced_at is null;
