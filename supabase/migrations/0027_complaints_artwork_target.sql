-- Complaints can now target an artwork directly (an Etsy-style "Report this
-- item" link on the artwork page), not only an order after purchase.
alter table admin.complaints add column if not exists artwork_id uuid;
alter table admin.complaints alter column order_id drop not null;
alter table admin.complaints add constraint complaints_target_check check (order_id is not null or artwork_id is not null);
