-- The way back from work.sql: what people changed since the move goes back into the settings, in the order the pages show it, and the move can be made again.
\set ON_ERROR_STOP on
insert into public.monitor_sites (id, name, token_sha256, settings) values ('00000000-0000-0000-0000-00000000d009', 'Back', repeat('d9', 32), '{"timezone":"Europe/Dublin"}'), ('00000000-0000-0000-0000-00000000d00a', 'Empty', repeat('da', 32), '{"a":1}');
insert into public.monitor_site_members (site_id, user_id, role) values ('00000000-0000-0000-0000-00000000d009', '00000000-0000-0000-0000-0000000000a1', 'owner');
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
do $$ declare s uuid := '00000000-0000-0000-0000-00000000d009'; j jsonb := public.monitor_list_work(s); begin
  j := public.monitor_do_work(s, '[{"in":"work","id":"u1","do":"add","title":"First","source":"person"}]', (j ->> 'seen')::bigint);
  j := public.monitor_do_work(s, '[{"in":"work","id":"u2","do":"add","title":"Second","source":"person"}]', (j ->> 'seen')::bigint);
  j := public.monitor_do_work(s, '[{"in":"work","id":"u1","do":"done","rev":1}]', (j ->> 'seen')::bigint);
  perform set_config('undo.was', (j -> 'work')::text, false);
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false) \g /dev/null
select count(*) as logged from public.monitor_work_log where site_id = '00000000-0000-0000-0000-00000000d009' \gset
\ir ../undo-work.sql
\ir ../undo-work.sql
do $$ declare s jsonb := (select settings from public.monitor_sites where id = '00000000-0000-0000-0000-00000000d009'); begin
  assert s -> 'work' = current_setting('undo.was')::jsonb, s::text; assert s ->> 'timezone' = 'Europe/Dublin' and s -> 'work' -> 0 ->> 'title' = 'Second' and s -> 'work' -> 1 ->> 'state' = 'done';
  assert (select settings from public.monitor_sites where id = '00000000-0000-0000-0000-00000000d00a') = '{"a":1}', 'a site with none is left as it is';
  assert not exists (select 1 from public.monitor_work), 'no second copy is left behind'; assert to_regprocedure('public.monitor_do_work(uuid, jsonb, bigint)') is null and to_regprocedure('public.monitor_list_work(uuid)') is null;
end $$;
select count(*) >= :logged as kept from public.monitor_work_log where site_id = '00000000-0000-0000-0000-00000000d009' \gset
\if :kept
\else
  \warn the history went
  \quit 3
\endif
-- A page from before the move saves again, and the move can be made once more.
update public.monitor_sites set settings = settings || '{"work":[{"id":"u3","title":"Third","state":"open"}]}' where id = '00000000-0000-0000-0000-00000000d009';
\ir ../work.sql
do $$ begin assert (select string_agg(id, ',') from public.monitor_work where site_id = '00000000-0000-0000-0000-00000000d009') = 'u3'; assert not (select settings ? 'work' from public.monitor_sites where id = '00000000-0000-0000-0000-00000000d009'); end $$;
delete from public.monitor_sites where id in ('00000000-0000-0000-0000-00000000d009', '00000000-0000-0000-0000-00000000d00a');
select 'undo-work.sql: all tests passed' as " ";
