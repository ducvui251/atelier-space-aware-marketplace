-- The VND total a MoMo / bank-transfer session was created for. Webhooks compare against this fixed number
-- instead of recomputing it from the current USD_VND_RATE, so a rate change cannot reject a correct payment.
alter table commerce.checkout_sessions add column if not exists amount_vnd bigint;
