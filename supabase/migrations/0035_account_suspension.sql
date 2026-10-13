-- Admin can suspend an account; the gateway stops serving a suspended user. History lives in admin_actions.
alter table account.users
  add column if not exists suspended_at timestamptz,
  add column if not exists suspension_reason text,
  add column if not exists suspended_by uuid;

create table if not exists account.admin_actions (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references account.users(id) on delete cascade,
  actor_id uuid not null references account.users(id),
  action varchar(20) not null check (action in ('suspend', 'reactivate')),
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists admin_actions_target_idx on account.admin_actions (target_user_id, created_at desc);
alter table account.admin_actions enable row level security;
alter table account.admin_actions force row level security;
create policy admin_actions_account_service_only
  on account.admin_actions for all to account_service
  using (true) with check (true);
grant select, insert on account.admin_actions to account_service;
