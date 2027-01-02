-- The way back from money.sql: budgets and invoice references are plain records again. Nothing kept is changed or removed, and only an owner or a
-- manager still sees or changes them (records.sql, team.sql). What stepwork.sql added, hours at a step, stays. It runs whole or not at all. Safe to re-run;
-- money.sql can be run again after it.
begin;
drop trigger if exists monitor_guard_money on public.monitor_records;
drop trigger if exists monitor_guard_money_gone on public.monitor_records;
drop function if exists public.monitor_guard_money();
drop function if exists public.monitor_keep_budget(text, jsonb, jsonb, text, bigint);
drop function if exists public.monitor_keep_invoice(uuid, text, jsonb, jsonb, text, bigint);
drop function if exists public.monitor_invoice_says(jsonb);
drop function if exists public.monitor_budget_no(text, jsonb);
drop function if exists public.monitor_cents(jsonb, numeric);
drop function if exists public.monitor_blank(jsonb);
drop function if exists public.monitor_words(jsonb);
commit;
