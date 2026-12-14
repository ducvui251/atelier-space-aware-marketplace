-- Vietnam payment methods: COD, MoMo and bank transfer (SePay) alongside Stripe.
-- checkout_sessions keeps its stripe_session_id key column but now holds provider-prefixed ids
-- (cs_... Stripe, momo_..., bank_..., cod_...), so the existing confirm/expire/sweep paths are reused.
alter table commerce.payments drop constraint if exists payments_method_check;
alter table commerce.payments add constraint payments_method_check
  check (method in ('card', 'wallet', 'cod', 'momo', 'bank_transfer'));

alter table commerce.checkout_sessions
  add column if not exists provider varchar(20) not null default 'stripe',
  add column if not exists payment_url text;
