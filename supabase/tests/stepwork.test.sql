-- Tests for stepwork.sql. Runs after plan.sql. The rules are put to the demo and the database together in stepwork-same.mjs, and reports at the
-- same moment in stepwork-race.sh; here: who may, and that nothing but the functions reaches the table.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_step (site uuid); grant all on t_step to authenticated, anon;
insert into t_step select id from public.monitor_sites where name = 'Self serve A';
create temp table t_was2 as select settings from public.monitor_sites where id = (select site from t_step);
update public.monitor_sites set settings = settings || '{"jobs":[{"id":"a","name":"Brackets"}]}' where id = (select site from t_step);
delete from public.monitor_plans where site_id = (select site from t_step);
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare s uuid := (select site from t_step); r jsonb; begin
  perform public.monitor_release_plan(s, 1, 'k1', '{"orders":[{"job":"a","name":"Brackets","steps":[{"station":"l"}]}]}', '[]');
  perform public.monitor_report_step(s, '{"id":"x","job":"a","step":1,"version":1,"n":0,"what":"start"}');
  perform public.monitor_report_step(s, '{"id":"x","job":"a","step":1,"version":1,"n":0,"what":"start"}');
  r := public.monitor_list_steps(s); assert jsonb_array_length(r) = 1 and r -> 0 ->> 'state' = 'going' and r -> 0 -> 'began' <> 'null', r::text;
  begin perform count(*) from public.monitor_step_reports; raise exception 'read the reports'; exception when insufficient_privilege then null; end;
  begin insert into public.monitor_step_reports (site_id, id, job, step, n, version, what, state, good, scrap, who) values (s, 'y', 'a', 1, 2, 1, 'done', 'done', 9, 0, 'x'); raise exception 'wrote a report'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_report_step(s, '{"job":"a","step":1,"version":1,"n":1,"what":"count","good":1,"scrap":0}'); raise exception 'kept one with no ID'; exception when not_null_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ declare s uuid := (select site from t_step); begin
  begin perform public.monitor_list_steps(s); raise exception 'read by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_report_step(s, '{"id":"z","job":"a","step":1,"version":1,"n":1,"what":"count","good":1,"scrap":0}'); raise exception 'reported by a stranger'; exception when insufficient_privilege then null; end;
end $$;
reset role; set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin perform public.monitor_list_steps((select site from t_step)); raise exception 'read by nobody'; exception when insufficient_privilege or invalid_authorization_specification then null; end;
  begin perform public.monitor_report_step((select site from t_step), '{}'); raise exception 'reported by nobody'; exception when insufficient_privilege or invalid_authorization_specification then null; end;
end $$;
reset role;
delete from public.monitor_step_reports; delete from public.monitor_plans where site_id = (select site from t_step);
update public.monitor_sites set settings = (select settings from t_was2) where id = (select site from t_step);
\echo ' stepwork.sql: all tests passed'
