-- Tests for people.sql. The rules are put to the demo and the database together in people-same.mjs; here: who sees and may what, that nobody learns why someone else
-- may not do something, that nothing typed in can pass for who said yes, that a site can still be removed, and the way back.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into public.monitor_sites (id, name, token_sha256, settings) values ('00000000-0000-0000-0000-00000000c0d1', 'People', repeat('9', 64), '{"jobs":[{"id":"a","name":"A"}]}');
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000' || x)::uuid, x || '@people.test' from unnest(array['51', '52', '53', '54', '55']) x;
insert into public.monitor_site_members (site_id, user_id, role) select '00000000-0000-0000-0000-00000000c0d1', ('00000000-0000-0000-0000-0000000000' || n)::uuid, r from (values ('51', 'owner'), ('52', 'manager'), ('53', 'technician'), ('54', 'viewer'), ('55', 'technician')) v (n, r);
create function pg_temp.s() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-00000000c0d1'::uuid $$;
create function pg_temp.no(p text, p_like text, p_state text default '22023') returns void language plpgsql as $$
begin execute p; raise exception 'allowed: %', p using errcode = 'XX001';
exception when sqlstate 'XX001' then raise; when others then assert sqlerrm like p_like and sqlstate = p_state, format('%s [%s] for %s', sqlerrm, sqlstate, p); end $$;
create function pg_temp.put(p_kind text, p_id text, p jsonb) returns jsonb language plpgsql as $$
declare o record; begin
  select * into o from public.monitor_list_records(pg_temp.s(), array[p_kind]) r where r.id = p_id;
  return public.monitor_save_record(pg_temp.s(), p_kind, p_id, coalesce(o.body, '{}') || p, coalesce(o.rev, 0)); end $$;
create function pg_temp.step(p jsonb) returns void language sql as $$ select public.monitor_report_step(pg_temp.s(), '{"job":"a","step":1,"version":1}' || p) $$;
create function pg_temp.as_(n text) returns void language sql as $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || n, false) $$;
set role authenticated;

select pg_temp.as_('52') \g /dev/null
do $$ declare b jsonb; begin   -- a manager sets it up, and who said yes is who did
  perform public.monitor_release_plan(pg_temp.s(), 1, 'k', '{"orders":[{"job":"a","name":"A","part":"p","steps":[{"station":"l"}]}]}', '[]');
  perform pg_temp.put('person', 't', '{"name":"Tess","account":"00000000-0000-0000-0000-000000000053","company":"","away":[{"from":"2099-01-05","to":"2099-01-06","why":"ill"}]}');
  perform pg_temp.put('person', 'o', '{"name":"Otto","type":"contractor","company":"Agency","last":"2099-12-31","account":"00000000-0000-0000-0000-000000000052","away":[{"from":"2099-01-05","to":"2099-01-06"}]}');
  perform pg_temp.put('need', 'run.l', '{"station":"l","work":"run","proof":true,"permit":true}');
  perform pg_temp.put('proof', 'po', '{"person":"o","what":"run","station":"l","ref":"Secret folder","from":"2026-01-01","state":"waiting"}');
  perform pg_temp.put('proof', 'po', '{"state":"confirmed","confirmedBy":"The owner"}');
  perform pg_temp.put('permit', 'mo', '{"person":"o","work":"run","station":"l","from":"2026-01-01","state":"given"}');
  perform pg_temp.put('permit', 'mo', '{"state":"taken","why":"Private reason"}');
  perform pg_temp.put('permit', 'mt', '{"person":"t","work":"run","station":"l","from":"2026-01-01","state":"given"}');
  select body into b from public.monitor_list_records(pg_temp.s(), array['proof']); assert b ->> 'confirmedBy' = '52' and b ->> 'addedBy' = '52', b::text;   -- the same person, and it says so
  select body into b from public.monitor_list_records(pg_temp.s(), array['person']) where id = 't'; assert b::text not like '%ill%', 'why someone is away is not kept';
end $$;
select pg_temp.as_('53') \g /dev/null
do $$ declare b jsonb; begin   -- a technician sees their own, and of others only what they need to work beside them
  assert (select count(*) from public.monitor_list_records(pg_temp.s(), array['proof'])) = 0 and (select string_agg(id, ',') from public.monitor_list_records(pg_temp.s(), array['permit'])) = 'mt';
  assert public.monitor_read_records(pg_temp.s(), array['proof', 'permit', 'person', 'need', 'turn', 'time'])::text not similar to '%(Secret|Private)%';
  assert (select count(*) from public.monitor_list_records(pg_temp.s(), array['person']) where body ? 'account') = 1 and (select body ? 'account' from public.monitor_list_records(pg_temp.s(), array['person']) where id = 't');
  perform pg_temp.put('proof', 'pt', '{"person":"t","what":"run","station":"l","ref":"Card","from":"2026-01-01","state":"waiting"}');
  perform pg_temp.no($q$ select pg_temp.put('proof', 'pt', '{"state":"confirmed"}') $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select pg_temp.put('proof', 'px', '{"person":"o","what":"run","station":"l","ref":"Card","from":"2026-01-01","state":"waiting"}') $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select public.monitor_save_record(pg_temp.s(), 'proof', 'po', '{"person":"t","state":"waiting"}', 2) $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select public.monitor_remove_record(pg_temp.s(), 'proof', 'po', 2) $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select pg_temp.put('permit', 'mx', '{"person":"t","work":"run","station":"l","from":"2026-01-01","state":"given"}') $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select pg_temp.put('need', 'run.l', '{"proof":false}') $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select public.monitor_remove_record(pg_temp.s(), 'need', 'run.l', 1) $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select pg_temp.put('person', 't', '{"name":"Me"}') $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select pg_temp.put('person', 'n', '{"name":"New"}') $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select pg_temp.step('{"id":"h0","n":0,"what":"start"}') $q$, 'say who is doing this step');
  perform pg_temp.no($q$ select pg_temp.step('{"id":"h0","n":0,"what":"start","person":"o"}') $q$, 'Otto can not do this. An owner or a manager can see why');   -- not the reason
  perform pg_temp.no($q$ select pg_temp.step('{"id":"h0","n":0,"what":"start","person":"t"}') $q$, 'it is not known whether Tess can do this: the proof that they can run it waits to be confirmed');
  select jsonb_object_agg(x ->> 'person', x - 'person') into b from jsonb_array_elements(public.monitor_who_can(pg_temp.s(), '2027-01-04')) x;
  assert b #>> '{o,can}' = 'no' and not b -> 'o' ? 'why' and b #>> '{t,can}' = 'unknown' and b -> 't' ? 'why', b::text;
  perform pg_temp.no($q$ select public.monitor_who_can(pg_temp.s(), 'soon') $q$, 'give a day as a date');
  perform pg_temp.no($q$ select count(*) from public.monitor_records $q$, 'permission denied%', '42501');
  perform pg_temp.no($q$ select count(*) from public.monitor_record_log $q$, 'permission denied%', '42501');
  perform pg_temp.no($q$ select count(*) from public.monitor_step_reports $q$, 'permission denied%', '42501');
end $$;
select pg_temp.as_('51') \g /dev/null
do $$ begin perform pg_temp.put('proof', 'pt', '{"state":"confirmed"}'); end $$;
select pg_temp.as_('53') \g /dev/null
do $$ begin   -- with both, they take the step, do it and send their hours; they say yes to none of it
  perform pg_temp.put('turn', 'a.1', jsonb_build_object('job', 'a', 'step', 1, 'person', 't', 'on', to_char(now() + interval '2 days', 'YYYY-MM-DD')));
  perform pg_temp.no($q$ select pg_temp.put('turn', 'a.1', '{"person":"o"}') $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.step('{"id":"h1","n":0,"what":"start","person":"t"}'); perform pg_temp.step('{"id":"h2","n":1,"what":"block","why":"Jam"}');
  perform pg_temp.put('time', 'tt', jsonb_build_object('person', 't', 'job', 'a', 'step', 1, 'on', to_char(now() at time zone 'Europe/Dublin', 'YYYY-MM-DD'), 'hours', 2, 'what', 'work', 'state', 'sent'));
  perform pg_temp.put('time', 'tt', '{"hours":3}');
  perform pg_temp.no($q$ select pg_temp.put('time', 'tt', '{"state":"approved"}') $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select pg_temp.put('time', 'to', '{"person":"o","job":"a","step":1,"hours":1,"what":"work","state":"sent"}') $q$, 'only an owner or a manager can do that', '42501');
end $$;
select pg_temp.as_('55') \g /dev/null
do $$ declare b jsonb; begin   -- a technician nobody has linked to a person sees no one's, and adds none
  assert (select count(*) from public.monitor_list_records(pg_temp.s(), array['proof', 'permit', 'time'])) = 0 and (select count(*) from public.monitor_list_records(pg_temp.s(), array['person']) where body ? 'account') = 0;
  perform pg_temp.no($q$ select pg_temp.put('proof', 'p5', '{"person":"t","what":"run","station":"l","ref":"Card","from":"2026-01-01","state":"waiting"}') $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select pg_temp.put('time', 't5', '{"person":null,"state":"sent"}') $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select public.monitor_remove_record(pg_temp.s(), 'turn', 'a.1', 1) $q$, 'only an owner or a manager can do that', '42501');
  b := public.monitor_who_can(pg_temp.s(), '2027-01-04'); assert jsonb_array_length(b) = 2 and b::text not like '%why%', b::text;
end $$;
select pg_temp.as_('54') \g /dev/null
do $$ begin   -- a viewer sees nobody's proof, permission, hours, account or days away, and changes nothing
  assert (select count(*) from public.monitor_list_records(pg_temp.s(), array['proof', 'permit', 'time'])) = 0;
  assert (select count(*) = 2 and not bool_or(body ?| array['account', 'away', 'last', 'company', 'type']) from public.monitor_list_records(pg_temp.s(), array['person']));
  perform pg_temp.no($q$ select public.monitor_who_can(pg_temp.s(), '2027-01-04') $q$, 'your role on this site%', '42501');
  perform pg_temp.no($q$ select pg_temp.put('person', 'n', '{"name":"New"}') $q$, 'your role on this site%', '42501');
  perform pg_temp.no($q$ select pg_temp.put('turn', 'a.1', '{"person":"t"}') $q$, 'your role on this site%', '42501');
end $$;
select pg_temp.as_('51') \g /dev/null
do $$ declare b jsonb; begin
  perform pg_temp.put('time', 'tt', '{"state":"approved","decidedBy":"X"}'); select body into b from public.monitor_list_records(pg_temp.s(), array['time']); assert b ->> 'sentBy' = '53' and b ->> 'decidedBy' = '51' and b -> 'hours' = '3', b::text;
  perform pg_temp.put('permit', 'mt', '{"state":"taken","why":"Moved"}');
  perform pg_temp.no($q$ select pg_temp.step(jsonb_build_object('id', 'h3', 'n', 2, 'what', 'clear', 'made', floor(extract(epoch from now())) - 7200)) $q$, 'Tess can not do this: their permission to run it was taken back');   -- reported as from before it was taken back
end $$;
reset role;
do $$ declare f text; begin   -- of what is added, only the one question can be asked from outside
  foreach f in array array['monitor_long_date', 'monitor_site_day', 'monitor_own_person', 'monitor_sees_person', 'monitor_person', 'monitor_or', 'monitor_proof_of', 'monitor_can', 'monitor_may_not', 'monitor_start_no', 'monitor_period_no', 'monitor_names_ok', 'monitor_names', 'monitor_keep_person',
      'monitor_keep_need', 'monitor_proof_says', 'monitor_keep_proof', 'monitor_permit_says', 'monitor_keep_permit', 'monitor_keep_turn', 'monitor_time_says', 'monitor_keep_time', 'monitor_guard_people'] loop
    assert (select count(*) = 1 and not bool_or(has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.proname = f), f; end loop;
  assert not has_function_privilege('anon', 'public.monitor_who_can(uuid, text, text)', 'execute') and has_function_privilege('authenticated', 'public.monitor_who_can(uuid, text, text)', 'execute');
end $$;
\i ../undo-people.sql
\i ../undo-people.sql
select pg_temp.as_('53') \g /dev/null
set role authenticated;
do $$ begin   -- the way back: nobody is checked, what was kept stays, and nobody sees more than before
  assert (select count(*) from public.monitor_list_records(pg_temp.s(), array['proof', 'permit', 'time'])) = 0 and (select count(*) from public.monitor_list_records(pg_temp.s(), array['person']) where body ? 'account') = 0;
  perform pg_temp.no($q$ select pg_temp.put('permit', 'mx', '{}') $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.no($q$ select public.monitor_save_record(pg_temp.s(), 'time', 'ty', '{"state":"approved"}', 0) $q$, 'only an owner or a manager can do that', '42501');
  perform pg_temp.step('{"id":"h4","n":2,"what":"clear"}');
end $$;
reset role;
do $$ begin assert (select count(*) from public.monitor_records where site_id = pg_temp.s()) = 9, (select string_agg(id, ',') from public.monitor_records where site_id = pg_temp.s()); end $$;
\i ../people.sql
delete from public.monitor_sites where id = '00000000-0000-0000-0000-00000000c0d1';
do $$ begin assert (select count(*) from public.monitor_records where site_id = '00000000-0000-0000-0000-00000000c0d1') = 0; end $$;
delete from auth.users where email like '%@people.test';
select ' people: all tests passed' as result;
