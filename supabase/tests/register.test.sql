-- Tests for register.sql. Runs after records.test.sql ('Self serve A' with member ...a1; ...a2 is not a member).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_reg (site uuid, a text, b text, tok text);
grant all on t_reg to authenticated, anon;
insert into public.monitor_sites (name, token_sha256, settings) values ('Register site', encode(sha256('regtok'), 'hex'),
  jsonb_build_object('jobs', jsonb_build_array(jsonb_build_object('id', 'r1', 'name', 'Brackets', 'robot', 'A1', 'qty', 100, 'start', to_char(now() - interval '1 day', 'YYYY-MM-DD"T"HH24:MI')))));
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Register site';
insert into t_reg (site) select id from public.monitor_sites where name = 'Register site';
create function pg_temp.h(n int) returns timestamptz language sql as $$ select date_trunc('hour', now(), 'UTC') - make_interval(hours => n) $$;
create function pg_temp.send(p_serial text, p_ago int) returns text language sql as $$
  select public.monitor_ingest('regtok', 'summary', format('r-%s-%s.json', p_serial, p_ago), jsonb_build_object('v', 1, 'robot', jsonb_build_object('model', 'UR10e', 'serial', p_serial),
    'periodFrom', to_char(pg_temp.h(p_ago) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'periodTo', to_char(pg_temp.h(p_ago - 1) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'summary', jsonb_build_object('cycles', jsonb_build_array(jsonb_build_array(extract(epoch from pg_temp.h(p_ago)) + 60, 30)))))::text $$;
do $$ declare r text; begin r := pg_temp.send('A1', 10); assert r like '%stored%', r; perform pg_temp.send('A1', 9), pg_temp.send('N9', 8), pg_temp.send('N9', 7); end $$;

set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare s uuid := (select site from t_reg); v jsonb; x text; n int; begin
  assert public.monitor_list_machines(s) = '[]', 'nothing registered yet';
  v := public.monitor_add_machines(s, '[{"name":"Cell 1","kind":"arm","place":"Hall A","link":{"source":"controller","name":"A1"}},{"name":"Mill","kind":"cnc"}]');
  update t_reg set a = v ->> 0, b = v ->> 1;
  assert v ->> 0 ~ '^HM-[2-9A-HJ-NP-Z]{8}$' and v ->> 0 <> v ->> 1, v::text;
  v := public.monitor_list_machines(s);
  assert v #>> '{0,alias}' = 'A1' and v #>> '{0,state}' = 'active' and v #>> '{1,state}' = 'draft' and v #>> '{1,alias}' = v #>> '{1,id}', v::text;
  -- One name, one machine. Nothing of a refused batch stays.
  begin perform public.monitor_add_machines(s, '[{"name":"Extra"},{"name":"Copy","link":{"source":"controller","name":"A1"}}]'); raise exception 'one name on two machines';
  exception when unique_violation then assert sqlerrm = 'this name is already linked to Cell 1', sqlerrm; end;
  assert jsonb_array_length(public.monitor_list_machines(s)) = 2, 'half a batch stayed';
  -- CDD-6: a state not in the list, and a change nobody defined.
  begin perform public.monitor_change_machine(s, (select a from t_reg), 1, '{"do":"edit","state":"broken"}'); raise exception 'odd state'; exception when sqlstate '22023' then null; end;
  begin perform public.monitor_change_machine(s, (select a from t_reg), 1, '{"do":"delete"}'); raise exception 'odd change'; exception when sqlstate '22023' then null; end;
  begin perform public.monitor_change_machine(s, (select a from t_reg), 1, '{"do":"retire","at":"yesterday"}'); raise exception 'odd time'; exception when sqlstate '22023' then null; end;
  -- CDD-3: a move keeps the ID and the old place.
  assert public.monitor_change_machine(s, (select a from t_reg), 1, '{"do":"move","place":"Hall B"}') = 2, 'version';
  v := public.monitor_list_machines(s) -> 0;
  assert v ->> 'id' = (select a from t_reg) and v #>> '{places,0,place}' = 'Hall A' and v #>> '{places,0,to}' is not null and v #>> '{places,1,place}' = 'Hall B' and v #>> '{places,1,to}' is null, v::text;
  -- A change made from an old copy is refused with a name.
  begin perform public.monitor_change_machine(s, (select a from t_reg), 1, '{"do":"edit","name":"X"}'); raise exception 'old copy saved'; exception when sqlstate '40001' then assert sqlerrm like 'changed by %', sqlerrm; end;
  -- No one touches the tables, or the parts not meant to be called.
  begin perform count(*) from public.monitor_machines; raise exception 'read the table'; exception when insufficient_privilege then null; end;
  begin delete from public.monitor_machine_links; raise exception 'deleted a link'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_register_retire((select a from t_reg), now()); raise exception 'called the inside'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_names_of(s, 'A1'); raise exception 'read the names'; exception when insufficient_privilege then null; end;
  update t_reg set tok = public.monitor_share_job(s, 'r1');
end $$;
reset role;

-- ICD-5: readings from an unknown machine are stored as they came and belong to no machine, until a person links the name.
do $$ declare s uuid := (select site from t_reg); begin
  assert (select count(*) from public.monitor_uploads where site_id = s and body #>> '{robot,serial}' = 'N9') = 2, 'kept';
  assert public.monitor_robot_at(s, 'N9', pg_temp.h(8)) = 'N9', 'not guessed';
  assert (public.monitor_shared_job((select tok from t_reg)) ->> 'made')::int = 2, 'the job counts the machine''s own';
end $$;
-- CDD-2: the new controller takes the old one's place 8 hours ago; one machine, one history, and the customer's count goes on.
set role authenticated;
do $$ declare s uuid := (select site from t_reg); v jsonb; begin
  begin perform public.monitor_change_machine(s, (select a from t_reg), 2, '{"do":"link","source":"controller","name":"N9"}'); raise exception 'two controllers at once'; exception when sqlstate '22023' then null; end;
  perform public.monitor_change_machine(s, (select a from t_reg), 2, jsonb_build_object('do', 'link', 'source', 'controller', 'name', 'N9', 'instead', true, 'at', extract(epoch from now() - interval '8 hours')::bigint));
  v := public.monitor_list_machines(s);
  assert jsonb_array_length(v) = 2 and v #>> '{0,alias}' = 'A1' and jsonb_array_length(v #> '{0,links}') = 2 and v #>> '{0,links,0,to}' is not null, v::text;
end $$;
reset role;
update public.monitor_job_shares set cached_at = null;
do $$ declare s uuid := (select site from t_reg); begin
  assert public.monitor_robot_at(s, 'N9', pg_temp.h(8)) = 'A1' and public.monitor_robot_at(s, 'N9', pg_temp.h(20)) = 'N9', 'from the swap on, not before';
  assert (public.monitor_shared_job((select tok from t_reg)) ->> 'made')::int = 4, 'the job counts on after a new controller';
  -- Alerts call it by its name whatever controller it runs on, and count it as one robot. Before the swap N9 was nobody's.
  assert (select called = 'Cell 1' and full_name = 'Cell 1 (UR5e N9)' and alias = 'A1' from public.monitor_robot_known(s, jsonb_build_object('robot', '{"model":"UR5e","serial":"N9"}'::jsonb, 'periodFrom', pg_temp.h(8)))), 'known after the swap: ' || (select k::text from public.monitor_robot_known(s, jsonb_build_object('robot', '{"model":"UR5e","serial":"N9"}'::jsonb, 'periodFrom', pg_temp.h(8))) k);
  assert (select called = 'UR5e N9' and full_name = 'UR5e N9' and alias = 'N9' and machine_id is null from public.monitor_robot_known(s, jsonb_build_object('robot', '{"model":"UR5e","serial":"N9"}'::jsonb, 'periodFrom', pg_temp.h(20)))), 'a name before it was linked';
  assert not has_function_privilege('authenticated', 'public.monitor_robot_known(uuid, jsonb)', 'execute') and not has_function_privilege('anon', 'public.monitor_robot_known(uuid, jsonb)', 'execute'), 'open to callers';
  -- The API says which machine each hour is from, and a reason given under the new controller's number is kept with the robot.
  insert into public.monitor_api_keys (site_id, name, scope, key_sha256, prefix) values (s, 'reg', 'write', encode(sha256('hb_reg'), 'hex'), 'hb_reg');
  assert exists (select 1 from jsonb_array_elements(public.halberd_api('hb_reg', 'hours', '{"since":"2000-01-01"}') -> 'rows') r where r #>> '{body,robot,serial}' = 'N9' and r #>> '{machine,name}' = 'Cell 1' and r #>> '{machine,serial}' = 'A1' and r #>> '{machine,id}' = (select a from t_reg)), 'hours name the machine';
  perform public.halberd_api('hb_reg', 'set_reason', jsonb_build_object('serial', 'N9', 'hour_from', extract(epoch from pg_temp.h(8))::bigint, 'reason', 2));
  assert (select settings #> '{reasons,A1}' is not null and settings #> '{reasons,N9}' is null from public.monitor_sites where id = s), 'the reason is kept with the robot';
  -- The server's own key can't delete a machine or give it another ID either.
  begin delete from public.monitor_machines where id = (select a from t_reg); raise exception 'deleted'; exception when insufficient_privilege then null; end;
  begin delete from public.monitor_machine_links where site_id = s; raise exception 'deleted links'; exception when insufficient_privilege then null; end;
  begin delete from public.monitor_machine_log where site_id = s; raise exception 'deleted the log'; exception when insufficient_privilege then null; end;
  begin update public.monitor_machines set id = 'HM-22222222' where id = (select a from t_reg); raise exception 'new ID'; exception when insufficient_privilege then null; end;
  assert (select count(*) from public.monitor_machine_log where site_id = s) = 4 and (select bool_and(user_id is not null and who <> '') from public.monitor_machine_log where site_id = s), 'every change is logged with who';
end $$;
-- Someone who is not a member, and someone signed out, read and change nothing (FT-16). Another site can't reach this machine.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ declare s uuid := (select site from t_reg); begin
  begin perform public.monitor_list_machines(s); raise exception 'read by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_add_machines(s, '[{"name":"X"}]'); raise exception 'added by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_change_machine(s, (select a from t_reg), 3, '{"do":"retire"}'); raise exception 'retired by a stranger'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare other uuid; begin
  select id into other from public.monitor_sites where name = 'Self serve A';
  begin perform public.monitor_change_machine(other, (select a from t_reg), 3, '{"do":"retire"}'); raise exception 'reached across sites'; exception when sqlstate '22023' then null; end;
  begin perform public.monitor_add_machines(other, jsonb_build_array(jsonb_build_object('name', 'X', 'replaces', (select a from t_reg)))); raise exception 'replaced across sites'; exception when sqlstate '22023' then null; end;
  -- The same serial number on another site is another machine.
  perform public.monitor_add_machines(other, '[{"name":"Theirs","link":{"source":"controller","name":"A1"}}]');
end $$;
reset role;
set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin perform public.monitor_list_machines((select site from t_reg)); raise exception 'read signed out'; exception when insufficient_privilege then null; end;
end $$;
reset role;
-- Halberd's own reporting key reads what a weekly report is made from and saves the report, and no more (monitor/pull.mjs, publish.mjs).
set role service_role;
do $$ declare s uuid; begin
  select id into s from public.monitor_sites where name = 'Register site';
  perform count(*) from public.monitor_uploads where site_id = s; perform count(*) from public.monitor_machine_links where site_id = s; perform count(*) from public.monitor_machines where site_id = s;
  insert into public.monitor_reports (site_id, title, week_ending, html) values (s, 'Weekly', '2027-01-10', 'a') on conflict (site_id, title, week_ending) do update set html = excluded.html;
  begin insert into public.monitor_machines (id, site_id, name, alias, who) values ('HM-33333333', s, 'x', 'x', 'x'); raise exception 'added a machine'; exception when insufficient_privilege then null; end;
  begin delete from public.monitor_reports where site_id = s; raise exception 'deleted a report'; exception when insufficient_privilege then null; end;
  begin perform count(*) from public.monitor_api_keys; raise exception 'read the keys'; exception when insufficient_privilege then null; end;
end $$;
reset role;
-- Deleting the site takes its register with it.
delete from public.monitor_sites where name = 'Register site';
do $$ begin
  assert not exists (select 1 from public.monitor_machines where id = (select a from t_reg)) and not exists (select 1 from public.monitor_machine_log where site_id = (select site from t_reg)), 'left behind';
end $$;
select 'register.sql: all tests passed' as result;
