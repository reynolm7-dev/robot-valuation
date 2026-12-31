-- Tests for work.sql before team.sql has run: every member may do everything, as today. The roles are in team.test.sql and work-same.mjs.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
-- The move: nothing lost, in the same order, each entry as it was.
do $$ declare s uuid := '00000000-0000-0000-0000-00000000d001'; begin
  assert (select settings from public.monitor_sites where id = s) = '{"timezone":"Europe/Dublin","jobs":[{"id":"j"}]}', 'the rest of the settings stays';
  assert (select string_agg(body ->> 'title', ',' order by pos desc) from public.monitor_work where site_id = s and list = 'work') = 'Third,Second,Twin,No id', 'every task, in order';
  assert (select body from public.monitor_work where site_id = s and id = 'w3') = '{"id":"w3","title":"Third","state":"open","by":"Ana","at":30,"odd":[1]}', 'as it was';
  assert (select count(distinct id) = 4 and bool_and(body ->> 'id' = id) from public.monitor_work where site_id = s and list = 'work'), 'each with an id of its own';
  assert (select count(*) = 5 and bool_and(act = 'moved' and user_id is null and not yes) from public.monitor_work_log where site_id = s), 'marked as moved, and never as an approval';
end $$;
-- The way back, as the file gives it.
begin;
drop trigger monitor_guard_work on public.monitor_sites;
update public.monitor_sites s set settings = s.settings || (select jsonb_object_agg(x.k, coalesce((select jsonb_agg(w.body order by w.pos desc)
  from public.monitor_work w where w.site_id = s.id and w.list = x.k), '[]')) from unnest(array['work', 'findings', 'fixes']) x(k));
do $$ begin assert (select settings #>> '{work,3,title}' = 'No id' and settings #>> '{findings,0,answer}' = 'wrong' from public.monitor_sites where name = 'Moved'), 'put back'; end $$;
rollback;

set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare s uuid := '00000000-0000-0000-0000-00000000d001'; j jsonb; k jsonb; begin
  begin perform 1 from public.monitor_work; raise exception 'read the table'; exception when insufficient_privilege then null; end;
  begin insert into public.monitor_work_log (site_id, list, id, rev, act, who) values (s, 'work', 'x', 1, 'add', 'x'); raise exception 'wrote the log'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_work_put(s, 'work', 'x', '{}', 'add', '{}'); raise exception 'reached a part of it'; exception when insufficient_privilege then null; end;
  j := public.monitor_list_work(s);
  assert j ->> 'role' = 'owner' and jsonb_array_length(j -> 'work') = 4 and (j -> 'revs' ->> 'work w3')::int = 1, j::text;
  -- A change from an old copy, and a second task for the same problem, name who was first.
  j := public.monitor_do_work(s, '[{"in":"work","id":"w3","do":"start","rev":1}]', (j ->> 'seen')::bigint);
  begin perform public.monitor_do_work(s, '[{"in":"work","id":"w3","do":"done","rev":1}]', (j ->> 'seen')::bigint); raise exception 'an old copy won'; exception when serialization_failure then assert sqlerrm ~ '^changed by ', sqlerrm; end;
  perform public.monitor_do_work(s, '[{"in":"work","id":"n1","do":"add","title":"Grip","source":"person","issue":"R2:Grip time"}]', (j ->> 'seen')::bigint);
  begin perform public.monitor_do_work(s, '[{"in":"work","id":"n2","do":"add","title":"Grip","source":"person","issue":"R2:Grip time"}]', (j ->> 'seen')::bigint); raise exception 'two tasks for one problem'; exception when serialization_failure then null; end;
  -- Tidying from an old copy is passed over, and holds up nothing else.
  k := public.monitor_do_work(s, '[{"in":"work","id":"w3","do":"verdict","v":"fixed","rev":1},{"in":"work","id":"n3","do":"add","title":"Sweep","source":"person"}]', 0);
  assert k -> 'work' -> 0 ->> 'title' = 'Sweep', k::text;
  -- A press is all or nothing.
  begin perform public.monitor_do_work(s, '[{"in":"work","id":"n4","do":"add","title":"One","source":"person"},{"in":"work","id":"zz","do":"start"}]', 0); raise exception 'half a press'; exception when serialization_failure then null; end;
  assert public.monitor_list_work(s) = k, 'nothing of it was kept';
  for j in select x from unnest(array['[]', '{}', '[5]', '[{"do":"add"}]', '[{"in":"other","id":"a","do":"add"}]', '[{"in":"work","id":"","do":"add"}]']::jsonb[]) x loop
    begin perform public.monitor_do_work(s, j, 0); raise exception 'took %', j; exception when sqlstate '22023' then null; end; end loop;
  begin perform public.monitor_save_settings(s, '{"work":[]}'); raise exception 'an old page saved'; exception when sqlstate '22023' then assert sqlerrm ~ 'Reload', sqlerrm; end;
end $$;
-- Sixty closed tasks at most, and every open one however old.
reset role;
insert into public.monitor_work (site_id, list, id, body, who) select '00000000-0000-0000-0000-00000000d001', 'work', 'c' || n, jsonb_build_object('id', 'c' || n, 'state', 'done', 'title', 'c'), 'x' from generate_series(1, 90) n;
set role authenticated;
do $$ declare j jsonb := public.monitor_list_work('00000000-0000-0000-0000-00000000d001'); begin
  assert jsonb_array_length(j -> 'work') = 60 and (select count(*) from jsonb_array_elements(j -> 'work') x where x ->> 'state' = 'open') = 4, 'open ones stay: ' || jsonb_array_length(j -> 'work');
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b9', false);
do $$ begin perform public.monitor_list_work('00000000-0000-0000-0000-00000000d001'); raise exception 'read another site'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.monitor_do_work('00000000-0000-0000-0000-00000000d001', '[{"in":"work","id":"q","do":"add","title":"x"}]', 0); raise exception 'changed another site'; exception when insufficient_privilege then null; end $$;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin perform public.monitor_list_work('00000000-0000-0000-0000-00000000d001'); raise exception 'read signed out'; exception when others then assert sqlstate = '28000', sqlerrm; end $$;
set role anon;
do $$ begin perform public.monitor_list_work('00000000-0000-0000-0000-00000000d001'); raise exception 'anon read'; exception when insufficient_privilege then null; end $$;
reset role;
delete from public.monitor_sites where name = 'Moved';
do $$ begin assert not exists (select 1 from public.monitor_work_log where site_id = '00000000-0000-0000-0000-00000000d001'), 'gone with its site'; end $$;
select 'all work checks passed' as result;
