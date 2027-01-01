-- The way back from buying.sql: suppliers, quotes, orders and deliveries are plain records again, and goods can go into stock without a check.
-- No record is changed or removed. It runs whole or not at all. Safe to re-run; buying.sql can be run again after it.
begin;
drop trigger if exists monitor_guard_buying on public.monitor_records;
drop trigger if exists monitor_guard_buying_gone on public.monitor_records;
drop function if exists public.monitor_guard_buying();
drop function if exists public.monitor_goods(uuid, jsonb);
drop function if exists public.monitor_goods_keep(uuid, text, text, jsonb, text);
drop function if exists public.monitor_offer_no(uuid, jsonb);
drop function if exists public.monitor_keep_purchase(uuid, jsonb, jsonb, text, bigint);
drop function if exists public.monitor_keep_supplier(uuid, text, jsonb, jsonb, text, bigint);
drop function if exists public.monitor_buy_state(jsonb);
drop function if exists public.monitor_buy_come(jsonb);
drop function if exists public.monitor_supplier_no(uuid, text);
drop function if exists public.monitor_buy_said(jsonb, int);
drop function if exists public.monitor_buy_over(jsonb, numeric, boolean);
drop function if exists public.monitor_buy_none(jsonb);
drop function if exists public.monitor_buy_num(jsonb);
commit;
