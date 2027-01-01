-- Tests for records.sql. Runs after activity.test.sql ('Self serve A' with member ...a1; ...a2 is not a member).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_rec (site uuid);
grant all on t_rec to authenticated, anon;
insert into t_rec select id from public.monitor_sites where name = 'Self serve A';

set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare s uuid := (select site from t_rec); r jsonb; n int; begin
  r := public.monitor_save_record(s, 'stock', 'bar-20', '{"qty":4}'); assert (r->>'rev')::int = 1, 'first version';
  r := public.monitor_save_record(s, 'stock', 'bar-20', '{"qty":3}', 1); assert (r->>'rev')::int = 2, 'second version';
  -- A save from an old copy is refused with a name, and the newer one stays.
  begin perform public.monitor_save_record(s, 'stock', 'bar-20', '{"qty":9}', 1); raise exception 'old copy saved';
  exception when sqlstate '40001' then assert sqlerrm like 'changed by %', sqlerrm; end;
  begin perform public.monitor_save_record(s, 'stock', 'bar-20', '{"qty":9}', 0); raise exception 'added over another';
  exception when sqlstate '40001' then null; end;
  assert (select body->>'qty' from public.monitor_list_records(s, array['stock'])) = '3', 'the newer one stays';
  -- A decision stays as it was made.
  perform public.monitor_save_record(s, 'approval', 'a1', '{"answer":"yes"}');
  begin perform public.monitor_save_record(s, 'approval', 'a1', '{"answer":"no"}', 1); raise exception 'decision changed';
  exception when insufficient_privilege then null; end;
  begin perform public.monitor_remove_record(s, 'approval', 'a1', 1); raise exception 'decision removed';
  exception when insufficient_privilege then null; end;
  -- Removing, then saving from a copy of what was removed.
  perform public.monitor_remove_record(s, 'stock', 'bar-20', 2);
  select count(*) into n from public.monitor_list_records(s, array['stock']); assert n = 0, 'removed';
  begin perform public.monitor_save_record(s, 'stock', 'bar-20', '{"qty":1}', 2); raise exception 'brought back by accident';
  exception when sqlstate '40001' then null; end;
  begin perform public.monitor_save_record(s, 'Bad kind', 'x', '{}'); raise exception 'bad kind';
  exception when check_violation then null; end;
  begin perform public.monitor_save_record(s, 'stock', 'big', jsonb_build_object('t', repeat('x', 16001))); raise exception 'too big';
  exception when check_violation then null; end;
  -- No one reads or edits the tables directly.
  begin perform count(*) from public.monitor_records; raise exception 'read the table'; exception when insufficient_privilege then null; end;
  begin perform count(*) from public.monitor_record_log; raise exception 'read the log'; exception when insufficient_privilege then null; end;
end $$;
-- Someone who is not a member of the site reads and writes nothing.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ declare s uuid := (select site from t_rec); begin
  begin perform public.monitor_list_records(s, array['approval']); raise exception 'read by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_record(s, 'stock', 'x', '{}'); raise exception 'written by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_remove_record(s, 'stock', 'x', 1); raise exception 'removed by a stranger'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role anon;
do $$ begin
  begin perform public.monitor_list_records((select site from t_rec), array['stock']); raise exception 'read signed out'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.monitor_record_log where kind = 'stock' and id = 'bar-20') = 3, 'two versions and the removal are kept';
end $$;
-- Read whole: every record in one answer, whatever a request for rows would be cut to, and nothing to a stranger.
-- Stock moves and checks are kept for years, so their lists are longer than the others. Put in by hand: saving them one by one is limited to 600 a minute.
insert into public.monitor_records (site_id, kind, id, body, who) select (select site from t_rec), k, 'n' || n, '{}', 'test' from generate_series(1, 5000) n, unnest(array['stock-move', 'inspection', 'plain']) k;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
set role authenticated;
do $$ declare s uuid := (select site from t_rec); r json; begin
  r := public.monitor_read_records(s, array['stock-move', 'plain']);
  assert json_array_length(r) = 10000, 'all of it: ' || json_array_length(r);
  assert r -> 0 ->> 'kind' is not null and r -> 0 -> 'body' is not null and r -> 0 ->> 'rev' = '1' and r -> 0 ->> 'by' = 'test' and r -> 0 ->> 'at' is not null and r -> 0 ->> 'id' is not null, 'each with what it is, who and when';
  assert public.monitor_read_records(s, array['nothing'])::text = '[]', 'an empty list, not nothing';
  perform public.monitor_save_record(s, 'stock-move', 'one-more', '{}'); perform public.monitor_save_record(s, 'inspection', 'one-more', '{}');
  begin perform public.monitor_save_record(s, 'plain', 'one-more', '{}'); raise exception 'went past the end'; exception when program_limit_exceeded then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ begin perform public.monitor_read_records((select site from t_rec), array['plain']); raise exception 'read by a stranger'; exception when insufficient_privilege then null; end $$;
reset role; set role anon;
do $$ begin perform public.monitor_read_records((select site from t_rec), array['plain']); raise exception 'read signed out'; exception when insufficient_privilege then null; end $$;
reset role;
select 'records.sql: all tests passed' as result;
