-- The way back from people.sql: nobody is checked at the start of a step, and people, needs, proof, permissions, steps given and hours are plain records again.
-- Nothing kept is changed or removed. Only an owner or a manager still sees proof, permissions and hours (records.sql), and nobody else does, their own included.
-- It runs whole or not at all. Run it before undo-money.sql. Safe to re-run; people.sql can be run again after it.
begin;
drop trigger if exists monitor_guard_people on public.monitor_records;
drop trigger if exists monitor_guard_people_gone on public.monitor_records;
drop function if exists public.monitor_guard_people();
drop function if exists public.monitor_who_can(uuid, text, text);
drop function if exists public.monitor_keep_time(uuid, text, jsonb, jsonb, text, bigint);
drop function if exists public.monitor_time_says(jsonb);
drop function if exists public.monitor_keep_turn(uuid, text, jsonb, text, bigint);
drop function if exists public.monitor_keep_permit(uuid, jsonb, jsonb, text, bigint);
drop function if exists public.monitor_permit_says(jsonb);
drop function if exists public.monitor_keep_proof(uuid, jsonb, jsonb, text, bigint);
drop function if exists public.monitor_proof_says(jsonb);
drop function if exists public.monitor_keep_need(text, jsonb);
drop function if exists public.monitor_keep_person(uuid, text, jsonb, jsonb);
drop function if exists public.monitor_names(jsonb);
drop function if exists public.monitor_names_ok(jsonb, int);
drop function if exists public.monitor_period_no(jsonb);
drop function if exists public.monitor_start_no(uuid, text, text, text, text, boolean, timestamptz);
drop function if exists public.monitor_may_not(uuid, text, text, text, text, text, text);
drop function if exists public.monitor_can(uuid, text, text, text, text, text);
drop function if exists public.monitor_proof_of(uuid, text, text, text, text, text, text);
drop function if exists public.monitor_or(jsonb);
drop function if exists public.monitor_person(uuid, text);
drop function if exists public.monitor_sees_person(uuid, text);
drop function if exists public.monitor_own_person(uuid);
drop function if exists public.monitor_site_day(uuid, timestamptz);
drop function if exists public.monitor_long_date(text);
drop index if exists public.monitor_records_person;
commit;
