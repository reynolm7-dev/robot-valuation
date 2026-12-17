-- Tests for monitor.sql. Each check raises an exception on failure; the last line prints the result.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_tok as select public.monitor_new_site('Test site') as token;
grant select on t_tok to anon, authenticated;
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a2') on conflict do nothing;
update public.profiles set is_staff = true where id = '00000000-0000-0000-0000-0000000000a1';

set role anon;
do $$
declare tok text := (select token from t_tok); r text;
begin
  r := public.monitor_ingest(tok, 'summary', 'h-2026-12-07T10.json', '{"v":1}');
  if r <> 'stored' then raise exception 'first upload: %', r; end if;
  r := public.monitor_ingest(tok, 'summary', 'h-2026-12-07T10.json', '{"v":1}');
  if r <> 'duplicate' then raise exception 'retry should be a duplicate: %', r; end if;
  begin perform public.monitor_ingest('wrong', 'summary', 'x.json', '{}'); raise exception 'bad token accepted';
  exception when sqlstate '28000' then null; end;
  begin perform public.monitor_ingest(tok, 'summary', '../etc/passwd', '{}'); raise exception 'bad name accepted';
  exception when check_violation then null; end;
  begin perform public.monitor_ingest(tok, 'command', 'x.json', '{}'); raise exception 'bad kind accepted';
  exception when check_violation then null; end;
  begin perform public.monitor_ingest(tok, 'event', 'big.json', jsonb_build_object('x', repeat('a', 700000))); raise exception 'oversize accepted';
  exception when sqlstate '54000' then null; end;
  begin perform count(*) from public.monitor_uploads; raise exception 'anon can read uploads';
  exception when insufficient_privilege then null; end;
  begin insert into public.monitor_uploads (site_id, kind, name, body, bytes) select id, 'summary', 'y.json', '{}', 2 from public.monitor_sites; raise exception 'anon can insert directly';
  exception when insufficient_privilege then null; end;
  begin perform public.monitor_new_site('Sneaky'); raise exception 'anon can create sites';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Readings: accepted, kept to their own daily budget (skipped past it, never an error), and pruned after 7 days.
do $$
declare tok text := (select token from t_tok); r text; big jsonb := jsonb_build_object('x', repeat('a', 500000));
begin
  r := public.monitor_ingest(tok, 'readings', 'readings-plc-1.json', '{"count":1}');
  if r <> 'stored' then raise exception 'readings should be stored: %', r; end if;
  for i in 1..19 loop perform public.monitor_ingest(tok, 'readings', 'readings-big-' || i || '.json', big); end loop;
  r := public.monitor_ingest(tok, 'readings', 'readings-big-20.json', big);
  if r <> 'skipped' then raise exception 'readings past 10 MB a day should be skipped: %', r; end if;
  r := public.monitor_ingest(tok, 'summary', 'h-2026-12-07T11.json', '{"v":1}');
  if r <> 'stored' then raise exception 'a full readings budget must not block summaries: %', r; end if;
  update public.monitor_uploads set received_at = now() - interval '8 days' where kind = 'readings';
  r := public.monitor_ingest(tok, 'readings', 'readings-plc-2.json', '{"count":1}');
  if r <> 'stored' then raise exception 'budget should reset after a day: %', r; end if;
  if (select count(*) from public.monitor_uploads where kind = 'readings') <> 1 then raise exception 'readings older than 7 days should be pruned'; end if;
  delete from public.monitor_uploads where kind = 'readings' or name = 'h-2026-12-07T11.json';
end $$;

-- A signed-in customer sees nothing; staff see the upload.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin if (select count(*) from public.monitor_uploads) <> 0 then raise exception 'non-staff can read uploads'; end if; end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin if (select count(*) from public.monitor_uploads) <> 1 then raise exception 'staff should see one upload'; end if; end $$;
reset role;

-- An inactive site is refused at once.
update public.monitor_sites set active = false;
set role anon;
do $$ begin perform public.monitor_ingest((select token from t_tok), 'summary', 'z.json', '{}'); raise exception 'inactive site accepted';
exception when sqlstate '28000' then null; end $$;
reset role;
select 'monitor tests passed' as result;
