-- Readiness is shared by replicas, including an initially empty catalog.
create table if not exists catalog_discovery.reconciliation_state (
  id smallint primary key check (id = 1),
  last_success_at timestamptz not null
);
alter table catalog_discovery.reconciliation_state enable row level security;
alter table catalog_discovery.reconciliation_state force row level security;
create policy reconciliation_state_owning_service_only
  on catalog_discovery.reconciliation_state for all to catalog_discovery_service
  using (true) with check (true);
grant select, insert, update, delete on catalog_discovery.reconciliation_state to catalog_discovery_service;
