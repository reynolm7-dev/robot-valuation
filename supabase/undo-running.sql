-- The way back from running.sql: instructions and handovers are plain records again, and no step asks which instruction it was worked to.
-- No record or report is changed or removed. What stepwork.sql added (rework, and the check before a step is finished) stays, and a step whose
-- instruction had checks can be passed without them. It runs whole or not at all. Safe to re-run; running.sql can be run again after it.
begin;
drop trigger if exists monitor_guard_running on public.monitor_records;
drop trigger if exists monitor_guard_running_gone on public.monitor_records;
drop function if exists public.monitor_guard_running();
drop function if exists public.monitor_keep_method(uuid, text, jsonb, jsonb, text, bigint);
drop function if exists public.monitor_keep_handover(jsonb, jsonb, text, bigint);
drop function if exists public.monitor_method_content(jsonb);
drop function if exists public.monitor_method_content_no(jsonb);
create or replace function public.monitor_step_method(p_site uuid, p_part text, p_step int, p_station text) returns jsonb
language sql stable security definer set search_path = '' as $$ select null::jsonb $$;   -- monitor_report_step asks it
commit;
