-- A customer's saved delivery addresses (recipient, phone, contact e-mail and the address), picked at checkout.
create table if not exists account.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references account.users(id) on delete cascade,
  label varchar(40),
  full_name text not null,
  phone text not null,
  contact_email text,
  address text not null,
  city text not null,
  state text,
  postal_code text not null,
  country char(2) not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists addresses_user_idx on account.addresses (user_id, created_at);
-- At most one default address per customer.
create unique index if not exists addresses_one_default_idx on account.addresses (user_id) where is_default;
alter table account.addresses enable row level security;
alter table account.addresses force row level security;
create policy addresses_account_service_only
  on account.addresses for all to account_service
  using (true) with check (true);
grant select, insert, update, delete on account.addresses to account_service;
