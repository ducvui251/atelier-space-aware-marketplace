-- A suspended artist can write to the admin (one report per 24 h, enforced by the account service).
create table if not exists account.suspension_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references account.users(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists suspension_reports_user_idx on account.suspension_reports (user_id, created_at desc);
alter table account.suspension_reports enable row level security;
alter table account.suspension_reports force row level security;
create policy suspension_reports_account_service_only
  on account.suspension_reports for all to account_service
  using (true) with check (true);
grant select, insert on account.suspension_reports to account_service;
