-- Tests for plan.sql. Runs after records.test.sql. The rules themselves are put to the demo and the database together in plan-same.mjs,
-- and two requests at the same moment in plan-race.sh; here: who may, what the tables keep, and the orders' own changes.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_plan (site uuid); grant all on t_plan to authenticated, anon;
insert into t_plan select id from public.monitor_sites where name = 'Self serve A';
create temp table t_was as select settings from public.monitor_sites where id = (select site from t_plan);
update public.monitor_sites set settings = settings || '{"jobs":[{"id":"a","name":"Brackets"},{"id":"b","name":"Caps"},{"id":"c","name":"Plates"}]}' where id = (select site from t_plan);

set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare s uuid := (select site from t_plan); r jsonb; begin
  perform public.monitor_save_record(s, 'item', 'bar', '{"name":"Bar","unit":"kg"}');
  perform public.monitor_save_record(s, 'stock-move', 'm1', '{"item":"bar","qty":100,"why":"count","seq":1}');
  r := public.monitor_reserve(s, '{"id":"r1","job":"a","item":"bar","qty":60,"unit":"kg","needed":"2027-01-10"}'); assert r = '{"state":"held"}', r::text;
  r := public.monitor_reserve(s, '{"id":"r2","job":"b","item":"bar","qty":60,"unit":"kg"}'); assert r ->> 'state' = 'refused' and (r ->> 'free')::numeric = 40, r::text;
  perform public.monitor_reserve(s, '{"id":"r3","job":"b","item":"bar","qty":30,"unit":"kg"}');
end $$;
do $$ declare s uuid := (select site from t_plan); r jsonb; begin   -- a transaction of its own, as each save is
  -- What the order uses comes out of its own promise.
  perform public.monitor_save_record(s, 'stock-move', 'm2', '{"item":"bar","qty":20,"why":"used","order":"a","seq":2}');
  r := public.monitor_reserve(s, '{"id":"r4","job":"c","item":"bar","qty":11,"unit":"kg"}'); assert (r ->> 'free')::numeric = 10, r::text;
  begin perform public.monitor_end_reservation(s, 'nothing'); raise exception 'ended nothing'; exception when sqlstate '22023' then null; end;
  -- No one reads or edits the tables, or calls the inner functions, directly.
  begin perform count(*) from public.monitor_reservations; raise exception 'read the promises'; exception when insufficient_privilege then null; end;
  begin insert into public.monitor_plans (site_id, version, key, body, who) values (s, 1, 'k', '{"orders":[]}', 'x'); raise exception 'wrote a plan'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_hold(s, '{}', null); raise exception 'called hold'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_stock_free(s, 'bar'); raise exception 'called free'; exception when insufficient_privilege then null; end;
end $$;
-- An order marked finished, or taken off the list, frees its stock in the same save.
reset role;
update public.monitor_sites set settings = jsonb_set(settings, '{jobs}', '[{"id":"a","name":"Brackets","finished":{"by":"x"}},{"id":"c","name":"Plates"}]') where id = (select site from t_plan);
do $$ declare s uuid := (select site from t_plan); begin
  assert (select string_agg(id || ' ' || state || ' ' || why, ', ' order by id) from public.monitor_reservations where site_id = s) = 'r1 ended The order was marked finished, r3 ended The order was removed', 'both ended';
  assert public.monitor_stock_free(s, 'bar') = 80, 'all that is left is free';
end $$;
-- A stranger, and someone not signed in, read and write nothing.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ declare s uuid := (select site from t_plan); begin
  begin perform public.monitor_list_plan(s); raise exception 'read by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_reserve(s, '{"id":"x","job":"c","item":"bar","qty":1,"unit":"kg"}'); raise exception 'promised by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_end_reservation(s, 'r1'); raise exception 'ended by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_release_plan(s, 1, 'k', '{"orders":[{"job":"c","name":"Plates"}]}', '[]'); raise exception 'released by a stranger'; exception when insufficient_privilege then null; end;
end $$;
reset role; set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin perform public.monitor_list_plan((select site from t_plan)); raise exception 'read by nobody'; exception when insufficient_privilege or invalid_authorization_specification then null; end;
end $$;
reset role;
-- Left as it was found.
delete from public.monitor_reservations; delete from public.monitor_records where kind in ('item', 'stock-move') and site_id = (select site from t_plan) and id in ('bar', 'm1', 'm2');
update public.monitor_sites set settings = (select settings from t_was) where id = (select site from t_plan);
\echo ' plan.sql: all tests passed'
