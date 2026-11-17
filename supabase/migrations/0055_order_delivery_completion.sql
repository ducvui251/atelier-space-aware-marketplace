-- Orders go To ship -> Shipped -> Completed again: the buyer confirms receipt, or the order completes by itself 48 hours
-- after it shipped. A buyer may also ask to return an order. Additive and safe to re-run.

-- 1. When an order shipped (set once), when it completed, and where a return request stands.
alter table commerce.orders add column if not exists shipped_at timestamptz;
alter table commerce.orders add column if not exists completed_at timestamptz;
alter table commerce.orders add column if not exists return_status varchar(10);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_return_status_check') then
    alter table commerce.orders add constraint orders_return_status_check check (return_status in ('requested', 'approved', 'rejected'));
  end if;
end $$;

-- 2. Orders that already shipped or completed keep a sensible history (completed ones stay completed).
update commerce.orders o set shipped_at = s.created_at
  from commerce.shipments s
  where s.order_id = o.id and o.shipped_at is null and o.status in ('shipped', 'completed');
update commerce.orders set completed_at = coalesce(shipped_at, updated_at) where status = 'completed' and completed_at is null;

-- 3. The 48 h sweep only ever looks at shipped orders.
create index if not exists orders_shipped_at_idx on commerce.orders (shipped_at) where status = 'shipped';

-- 4. A return request is a complaint of its own kind.
alter table admin.complaints drop constraint if exists complaints_kind_check;
alter table admin.complaints add constraint complaints_kind_check check (kind in ('report', 'ai_flag_dispute', 'return'));
