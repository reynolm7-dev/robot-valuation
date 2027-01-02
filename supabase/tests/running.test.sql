-- Tests for running.sql. The rules are put to the demo and the database together in running-same.mjs; here: who may, that nothing typed in can
-- pass for who did it, that a site can still be removed, and the way back.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into public.monitor_sites (id, name, token_sha256, settings) values ('00000000-0000-0000-0000-00000000c0c0', 'Running', repeat('7', 64), '{"jobs":[{"id":"a","name":"A"}]}');
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000' || x)::uuid, x || '@run.test' from unnest(array['91', '92', '93', '94']) x;
insert into public.monitor_site_members (site_id, user_id, role) select '00000000-0000-0000-0000-00000000c0c0', ('00000000-0000-0000-0000-0000000000' || n)::uuid, r from (values ('91', 'owner'), ('92', 'manager'), ('93', 'technician'), ('94', 'viewer')) v (n, r);
create function pg_temp.no(p text, p_like text, p_state text default '22023') returns void language plpgsql as $$
begin execute p; raise exception 'allowed: %', p using errcode = 'XX001';
exception when sqlstate 'XX001' then raise; when others then assert sqlerrm like p_like and sqlstate = p_state, format('%s [%s] for %s', sqlerrm, sqlstate, p); end $$;
-- Saves a record with this put over what is kept.
create function pg_temp.put(p_id text, p jsonb, p_kind text default 'method') returns jsonb language plpgsql as $$
declare s uuid := '00000000-0000-0000-0000-00000000c0c0'; o record; begin
  select * into o from public.monitor_list_records(s, array[p_kind]) r where r.id = p_id;
  return public.monitor_save_record(s, p_kind, p_id, coalesce(o.body, '{}') || p, coalesce(o.rev, 0)); end $$;
create function pg_temp.as_(n text) returns void language sql as $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || n, false) $$;
set role authenticated;

select pg_temp.as_('93') \g /dev/null
do $$ declare b jsonb; begin   -- a technician writes one and sends it, and can't approve it
  perform pg_temp.put('p.1.1', '{"part":"p","step":1,"station":"l","n":1,"title":"Turn","lines":["Turn it"],"checks":[],"note":null,"state":"draft"}');
  perform pg_temp.put('p.1.1', '{"state":"review"}');
  perform pg_temp.no($q$ select pg_temp.put('p.1.1', '{"state":"approved"}') $q$, '%', '42501');
  perform pg_temp.put('h', '{"shift":"Early","from":1,"to":2,"giver":"Ann","note":"","open":[],"state":"given"}', 'handover');
end $$;
select pg_temp.as_('94') \g /dev/null
do $$ begin   -- a viewer reads, and changes nothing
  assert (select count(*) from public.monitor_list_records('00000000-0000-0000-0000-00000000c0c0', array['method', 'handover'])) = 2;
  perform pg_temp.no($q$ select pg_temp.put('h', '{"state":"taken","taker":"Vic"}', 'handover') $q$, '%', '42501');
  perform pg_temp.no($q$ select pg_temp.put('p.1.1', '{"state":"draft","why":"x"}') $q$, '%', '42501');
end $$;
select pg_temp.as_('92') \g /dev/null
do $$ declare b jsonb; s uuid := '00000000-0000-0000-0000-00000000c0c0'; begin   -- a manager approves, under their own account whatever is sent, and releases a plan
  perform pg_temp.put('p.1.1', '{"state":"approved","approvedBy":"The owner","approvedAt":1,"writtenBy":"Me"}');
  select body into b from public.monitor_list_records(s, array['method']); assert b ->> 'approvedBy' <> 'The owner' and b ->> 'writtenBy' <> 'Me' and b ->> 'writtenBy' <> b ->> 'approvedBy' and (b ->> 'approvedAt')::bigint > 1, b::text;
  perform public.monitor_release_plan(s, 1, 'k', '{"orders":[{"job":"a","name":"A","part":"p","steps":[{"station":"l"}]}]}', '[]');
end $$;
select pg_temp.as_('93') \g /dev/null
do $$ declare s uuid := '00000000-0000-0000-0000-00000000c0c0'; begin
  perform pg_temp.no(format('select public.monitor_report_step(%L, %L)', s, '{"id":"r1","job":"a","step":1,"version":1,"n":0,"what":"start"}'), 'revision 1 of the instruction%', '40001');
  perform public.monitor_report_step(s, '{"id":"r1","job":"a","step":1,"version":1,"n":0,"what":"start","method":"p.1.1"}');
  assert public.monitor_list_steps(s) -> 0 ->> 'method' = 'p.1.1';
  perform pg_temp.no($q$ select pg_temp.put('p.1.1', '{"state":"withdrawn","why":"x"}') $q$, '%', '42501');
  perform pg_temp.put('h', '{"state":"taken","taker":"Ben"}', 'handover');
  perform pg_temp.no(format('select public.monitor_remove_record(%L, ''handover'', ''h'', 2)', s), 'a handover can not be removed', '42501');
  begin perform public.monitor_step_method(s, 'p', 1, 'l'); raise exception 'called from outside'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_keep_handover(null, '{}', 'x', 1); raise exception 'called from outside'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- The way back: every record and report stays, a step asks for no instruction, and running.sql can be run again.
create temp table was_running as select * from public.monitor_records where site_id = '00000000-0000-0000-0000-00000000c0c0';
\ir ../undo-running.sql
\ir ../undo-running.sql
set role authenticated;
do $$ begin perform public.monitor_report_step('00000000-0000-0000-0000-00000000c0c0', '{"id":"r2","job":"a","step":1,"version":1,"n":1,"what":"count","good":5,"scrap":0}'); end $$;
reset role;
do $$ begin assert (select count(*) from was_running) = 2 and not exists ((table was_running) except (select * from public.monitor_records)), 'every record stays as it was'; assert not exists (select 1 from pg_trigger where tgname like 'monitor\_guard\_running%'); end $$;
\ir ../running.sql
do $$ begin assert (select count(*) from pg_trigger where tgname like 'monitor\_guard\_running%' and tgenabled = 'O') = 2; assert public.monitor_step_method('00000000-0000-0000-0000-00000000c0c0', 'p', 1, 'l') ->> 'id' = 'p.1.1'; end $$;
delete from public.monitor_sites where id = '00000000-0000-0000-0000-00000000c0c0';   -- and all it kept goes with it
select 'running.sql: all tests passed';
