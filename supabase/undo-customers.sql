-- The way back from customers.sql. The rules for customers and for orders marked sent go; every record and its history stay as they are.
-- The site before it (6bbcf10) works either way, so run this only if the triggers themselves are at fault.
-- One thing stays on purpose: monitor_log_contact, which keeps a person's details out of the history whoever writes them.
-- It runs whole or not at all. Safe to re-run; customers.sql can be run again after it, and then copies the orders sent in between. An order
-- whose "sent" was taken back in between keeps its record until the order is saved again.
begin;
drop trigger if exists monitor_keep_sent on public.monitor_sites;
drop trigger if exists monitor_guard_customers_kept on public.monitor_records;
drop trigger if exists monitor_guard_customers_removed on public.monitor_records;
drop function if exists public.monitor_keep_sent();
drop function if exists public.monitor_guard_customers();
drop function if exists public.monitor_customer_name_ok(jsonb);
drop function if exists public.monitor_sent_record(jsonb);
drop function if exists public.monitor_customer_history(uuid, text[]);
commit;
