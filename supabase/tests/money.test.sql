-- Tests for money.sql. The rules are put to the demo and the database together in money-same.mjs; here: who sees and may, a manager's limit, that
-- nothing typed in can pass for who said yes, that hours are open to who works there, that a site can still be removed, and the way back.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into public.monitor_sites (id, name, token_sha256, settings) values ('00000000-0000-0000-0000-00000000c0d0', 'Money', repeat('8', 64), '{"jobs":[{"id":"a","name":"A"}]}');
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000' || x)::uuid, x || '@money.test' from unnest(array['61', '62', '63', '64']) x;
insert into public.monitor_site_members (site_id, user_id, role, approve_limit) select '00000000-0000-0000-0000-00000000c0d0', ('00000000-0000-0000-0000-0000000000' || n)::uuid, r, l from (values ('61', 'owner', null), ('62', 'manager', 500), ('63', 'technician', null), ('64', 'viewer', null)) v (n, r, l);
create function pg_temp.no(p text, p_like text, p_state text default '22023') returns void language plpgsql as $$
begin execute p; raise exception 'allowed: %', p using errcode = 'XX001';
exception when sqlstate 'XX001' then raise; when others then assert sqlerrm like p_like and sqlstate = p_state, format('%s [%s] for %s', sqlerrm, sqlstate, p); end $$;
create function pg_temp.put(p_kind text, p_id text, p jsonb) returns jsonb language plpgsql as $$
declare s uuid := '00000000-0000-0000-0000-00000000c0d0'; o record; begin
  select * into o from public.monitor_list_records(s, array[p_kind]) r where r.id = p_id;
  return public.monitor_save_record(s, p_kind, p_id, coalesce(o.body, '{}') || p, coalesce(o.rev, 0)); end $$;
create function pg_temp.as_(n text) returns void language sql as $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || n, false) $$;
set role authenticated;

select pg_temp.as_('62') \g /dev/null
do $$ declare b jsonb; s uuid := '00000000-0000-0000-0000-00000000c0d0'; begin   -- a manager writes one, and says yes up to their limit
  perform pg_temp.put('budget', 'job.a', '{"about":"job","ref":"a","n":1,"state":"draft","lines":[{"kind":"material","cents":50001}],"madeBy":"The owner"}');
  perform pg_temp.no($q$ select pg_temp.put('budget', 'job.a', '{"state":"approved"}') $q$, 'this is over your limit of 500%', '42501');
  perform pg_temp.put('budget', 'job.a', '{"lines":[{"kind":"material","cents":50000}]}');
  perform pg_temp.put('budget', 'job.a', '{"state":"approved","approvedBy":"The owner","approvedAt":1,"versions":[1]}');
  select body into b from public.monitor_list_records(s, array['budget']); assert b ->> 'approvedBy' <> 'The owner' and b ->> 'madeBy' <> 'The owner' and (b ->> 'approvedAt')::bigint > 1 and b -> 'versions' = '[]', b::text;
  perform pg_temp.put('budget', 'job.a', '{"next":{"lines":[{"kind":"material","cents":60000}],"why":"Bar went up"}}');   -- asking for more is not saying yes to it
  perform pg_temp.no($q$ select pg_temp.put('budget', 'job.a', '{"n":2,"lines":[{"kind":"material","cents":60000}]}') $q$, 'this is over your limit of 500%', '42501');
  perform pg_temp.put('invoice', 'i1', '{"way":"in","number":"T1","party":"Plater","job":"a","kind":"outside","date":"2026-12-01","net":5000,"cur":"EUR"}');
  perform public.monitor_release_plan(s, 1, 'k', '{"orders":[{"job":"a","name":"A","part":"p","steps":[{"station":"l"}]}]}', '[]');
end $$;
select pg_temp.as_('61') \g /dev/null
do $$ declare b jsonb; begin   -- an owner's yes has no limit, and the one before it stays on record
  b := pg_temp.put('budget', 'job.a', '{"n":2,"lines":[{"kind":"material","cents":60000}]}');
  select body into b from public.monitor_list_records('00000000-0000-0000-0000-00000000c0d0', array['budget']); assert b -> 'n' = '2' and b #> '{versions,0,lines,0,cents}' = '50000' and b ->> 'why' = 'Bar went up', b::text;
  perform pg_temp.no($q$ select public.monitor_remove_record('00000000-0000-0000-0000-00000000c0d0', 'budget', 'job.a', 5) $q$, '%', '42501');
end $$;
select pg_temp.as_('63') \g /dev/null
do $$ declare s uuid := '00000000-0000-0000-0000-00000000c0d0'; begin   -- a technician is shown neither and changes neither, and a refusal says nothing of them; their hours are kept
  assert (select count(*) from public.monitor_list_records(s, array['budget', 'invoice'])) = 0;
  perform pg_temp.no(format('select public.monitor_save_record(%L, %L, %L, %L, 0)', s, 'invoice', 'i9', '{"way":"in","number":"T1","party":"Plater","date":"2026-12-01","net":5000,"cur":"EUR"}'), 'only an owner or a manager can do that', '42501');
  perform pg_temp.no(format('select public.monitor_save_record(%L, %L, %L, %L, 0)', s, 'budget', 'job.b', '{}'), 'only an owner or a manager can do that', '42501');
  perform public.monitor_report_step(s, '{"id":"h1","job":"a","step":1,"version":1,"n":0,"what":"start"}');
  perform public.monitor_report_step(s, '{"id":"h2","job":"a","step":1,"version":1,"n":1,"what":"hours","hours":1.5}');
  assert public.monitor_list_steps(s) #> '{0,hours}' = '1.5';
end $$;
select pg_temp.as_('64') \g /dev/null
do $$ declare s uuid := '00000000-0000-0000-0000-00000000c0d0'; begin
  assert (select count(*) from public.monitor_list_records(s, array['budget', 'invoice'])) = 0;
  perform pg_temp.no(format('select public.monitor_save_record(%L, %L, %L, %L, 0)', s, 'budget', 'job.b', '{}'), 'your role on this site%', '42501');
  perform pg_temp.no(format('select public.monitor_report_step(%L, %L)', s, '{"id":"h3","job":"a","step":1,"version":1,"n":2,"what":"hours","hours":2}'), '%', '42501');
end $$;
reset role;
do $$ declare f text; begin   -- nothing of it can be called from outside
  foreach f in array array['monitor_words', 'monitor_blank', 'monitor_cents', 'monitor_budget_lines', 'monitor_budget_total', 'monitor_budget_no', 'monitor_keep_budget', 'monitor_invoice_says', 'monitor_keep_invoice', 'monitor_guard_money'] loop
    assert (select count(*) = 1 and not bool_or(has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.proname = f), f; end loop;
end $$;
\i ../undo-money.sql
\i ../undo-money.sql
select pg_temp.as_('63') \g /dev/null
set role authenticated;
do $$ begin   -- the way back keeps what was kept, and who may see it
  assert (select count(*) from public.monitor_list_records('00000000-0000-0000-0000-00000000c0d0', array['budget', 'invoice'])) = 0;
  perform pg_temp.no($q$ select public.monitor_save_record('00000000-0000-0000-0000-00000000c0d0', 'budget', 'job.b', '{}', 0) $q$, 'only an owner or a manager%', '42501');
end $$;
reset role;
do $$ begin assert (select count(*) from public.monitor_records where site_id = '00000000-0000-0000-0000-00000000c0d0') = 2; end $$;
\i ../money.sql
delete from public.monitor_sites where id = '00000000-0000-0000-0000-00000000c0d0';
do $$ begin assert (select count(*) from public.monitor_records where site_id = '00000000-0000-0000-0000-00000000c0d0') = 0; end $$;
delete from auth.users where email like '%@money.test';
select ' money: all tests passed' as result;
