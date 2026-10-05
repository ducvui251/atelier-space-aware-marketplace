-- Records what an order's artwork cost before any storewide sale and the percent taken off,
-- so sales can be analysed later. Nullable: orders placed without a sale (and every order that
-- existed before this migration) keep both columns null. total_amount stays the amount charged.

alter table commerce.orders
  add column if not exists list_price numeric(12, 2),
  add column if not exists discount_percent numeric(5, 2);
