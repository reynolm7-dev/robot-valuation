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
  r := public.monitor_ingest(tok, 'summary', 'h-2026-12-07T10.json', '{"v":1,"periodFrom":"2026-12-07T10:00:00Z","periodTo":"2026-12-07T11:00:00Z","summary":null}');
  if r <> 'stored' then raise exception 'first upload: %', r; end if;
  r := public.monitor_ingest(tok, 'summary', 'h-2026-12-07T10.json', '{"v":1,"periodFrom":"2026-12-07T10:00:00Z","periodTo":"2026-12-07T11:00:00Z","summary":null}');
  if r <> 'duplicate' then raise exception 'retry should be a duplicate: %', r; end if;
  begin perform public.monitor_ingest('wrong', 'summary', 'x.json', '{}'); raise exception 'bad token accepted';
  exception when sqlstate '28000' then null; end;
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
declare tok text := (select token from t_tok); r text; big jsonb := jsonb_build_object('v', 1, 'connector', '{"id":"plc"}'::jsonb, 'readings', '[]'::jsonb, 'x', repeat('a', 500000));
begin
  r := public.monitor_ingest(tok, 'readings', 'readings-plc-1.json', '{"v":1,"connector":{"id":"plc"},"readings":[{"assetId":"m1","t":1,"signal":"state","value":"idle"}]}');
  if r <> 'stored' then raise exception 'readings should be stored: %', r; end if;
  for i in 1..19 loop perform public.monitor_ingest(tok, 'readings', 'readings-big-' || i || '.json', big); end loop;
  r := public.monitor_ingest(tok, 'readings', 'readings-big-20.json', big);
  if r <> 'skipped' then raise exception 'readings past 10 MB a day should be skipped: %', r; end if;
  r := public.monitor_ingest(tok, 'summary', 'h-2026-12-07T11.json', '{"v":1,"periodFrom":"2026-12-07T10:00:00Z","periodTo":"2026-12-07T11:00:00Z","summary":null}');
  if r <> 'stored' then raise exception 'a full readings budget must not block summaries: %', r; end if;
  update public.monitor_uploads set received_at = now() - interval '8 days' where kind = 'readings';
  r := public.monitor_ingest(tok, 'readings', 'readings-plc-2.json', '{"v":1,"connector":{"id":"plc"},"readings":[{"assetId":"m1","t":1,"signal":"state","value":"idle"}]}');
  if r <> 'stored' then raise exception 'budget should reset after a day: %', r; end if;
  if (select count(*) from public.monitor_uploads where kind = 'readings') <> 1 then raise exception 'readings older than 7 days should be pruned'; end if;
  delete from public.monitor_uploads where kind = 'readings' or name = 'h-2026-12-07T11.json';
end $$;

-- What Halberd can't use is refused, never raised (a reader would send it again for ever), and kept with the reason.
do $$
declare tok text := (select token from t_tok); r text; x record; n int;
  from_to text := '"periodFrom":"2026-12-07T10:00:00Z","periodTo":"2026-12-07T11:00:00Z"';
begin
  for x in select * from (values
    ('summary', '../etc/passwd', '{"v":1}', 'name'), ('command', 'k.json', '{"v":1}', 'kind'),
    ('summary', 'a1.json', '[1]', 'shape'), ('summary', 'a2.json', 'null', 'shape'), ('status', 'a3.json', '{}', 'version'),
    ('status', 'a4.json', '{"v":2}', 'version'), ('status', 'a5.json', '{"v":"1"}', 'version'),
    ('summary', 'a6.json', '{"v":1,"summary":null}', 'period'), ('summary', 'a7.json', '{"v":1,"periodFrom":"soon","periodTo":"later"}', 'period'),
    ('summary', 'a8.json', '{"v":1,"periodFrom":"2026-12-07T11:00:00Z","periodTo":"2026-12-07T10:00:00Z"}', 'period'),
    ('summary', 'a9.json', '{"v":1,"periodFrom":"2026-02-31T11:00:00Z","periodTo":"2026-12-07T10:00:00Z"}', 'period'),
    ('summary', 'z1.json', '{"v":1,"periodFrom":"2026-12-07T10:00 Nowhere/Land","periodTo":"2026-12-07T11:00:00Z"}', 'period'),
    ('summary', 'z2.json', '{"v":1,"periodFrom":"2026-12-07T10:00:00+99","periodTo":"2026-12-07T11:00:00Z"}', 'period'),
    ('summary', 'b1.json', '{"v":1,' || from_to || ',"summary":"none"}', 'figures'), ('summary', 'b2.json', '{"v":1,' || from_to || ',"summary":{},"findings":{}}', 'figures'),
    ('event', 'b3.json', '{"v":1,"kind":"Protective stop"}', 'stop'), ('event', 'b4.json', '{"v":1,"at":5}', 'stop'),
    ('readings', 'b5.json', '{"v":1,"connector":{"id":"plc"}}', 'readings'), ('readings', 'b6.json', '{"v":1,"readings":[]}', 'readings'),
    ('readings', 'b7.json', '{"v":1,"connector":{"id":"plc"},"readings":[{"assetId":"m","t":1,"signal":"s"},{"t":1,"signal":"s"}]}', 'readings'),
    ('readings', 'b8.json', '{"v":1,"connector":{"id":"plc"},"readings":["x"]}', 'readings')) v(kind, name, body, why)
  loop
    r := public.monitor_ingest(tok, x.kind, x.name, x.body::jsonb);
    if r <> 'refused' then raise exception '% should be refused: %', x.name, r; end if;
    if not exists (select 1 from public.monitor_refused f where f.name = x.name and f.why = x.why and f.kind = x.kind) then
      raise exception '% should be kept as %, not %', x.name, x.why, (select f.why from public.monitor_refused f where f.name = x.name); end if;
  end loop;
  if (select body from public.monitor_refused where name = 'a6.json') is distinct from '{"v":1,"summary":null}'::jsonb then raise exception 'the refused file itself should be kept'; end if;
  if public.monitor_ingest(tok, null, null, null) <> 'refused' then raise exception 'nothing at all should be refused'; end if;
  if public.monitor_ingest(tok, 'summary', repeat('n', 5000), '{}') <> 'refused' then raise exception 'a long name should be refused'; end if;
  -- Too big: refused, with its size and not its body.
  r := public.monitor_ingest(tok, 'event', 'big.json', jsonb_build_object('v', 1, 'x', repeat('a', 700000)));
  if r <> 'refused' or not exists (select 1 from public.monitor_refused where name = 'big.json' and why = 'size' and body is null and bytes > 600000) then raise exception 'oversize: %', r; end if;
  -- Sent again: still refused, still one row. Sent again once Halberd can use it: stored, and off the list.
  n := (select count(*) from public.monitor_refused);
  perform public.monitor_ingest(tok, 'summary', 'a6.json', '{"v":1,"summary":null}');
  if (select count(*) from public.monitor_refused) <> n then raise exception 'a repeat should not add a row'; end if;
  r := public.monitor_ingest(tok, 'summary', 'a6.json', ('{"v":1,' || from_to || ',"summary":null}')::jsonb);
  if r <> 'stored' or exists (select 1 from public.monitor_refused where name = 'a6.json') then raise exception 'a mended file should be stored and off the list: %', r; end if;
  -- What readers send today passes: an hour without a robot, a stop, a start and a check.
  if public.monitor_ingest(tok, 'event', 'c1.json', '{"v":1,"at":1796637600.5,"kind":"Protective stop","samples":[]}') <> 'stored'
    or public.monitor_ingest(tok, 'summary', 'c2.json', ('{"v":1,"robot":null,' || from_to || ',"summary":{"cycles":[]},"findings":[]}')::jsonb) <> 'stored'
    or public.monitor_ingest(tok, 'status', 'c3.json', '{"v":1,"check":{"ok":true}}') <> 'stored' then raise exception 'a good file was refused'; end if;
  -- Batches skipped over the daily limit show as one line a day, with how many.
  if (select times from public.monitor_refused where why = 'budget') is distinct from 1 then raise exception 'a skipped batch should be counted'; end if;
  -- A broken reader can't fill the database: 500 rows a site at most, 10 MB of files, 90 days.
  for i in 1..30 loop perform public.monitor_ingest(tok, 'status', 'fat-' || i || '.json', jsonb_build_object('x', repeat('b', 500000))); end loop;
  if (select sum(bytes) from public.monitor_refused where body is not null) > 10000000 then raise exception 'refused files over 10 MB are kept'; end if;
  if (select count(*) from public.monitor_refused where name like 'fat-%') <> 30 then raise exception 'every refusal should be listed'; end if;
  update public.monitor_refused set received_at = now() - interval '91 days' where name = 'fat-1.json';
  for i in 1..510 loop perform public.monitor_ingest(tok, 'status', 'many-' || i || '.json', '{}'); end loop;
  if (select count(*) from public.monitor_refused) <> 500 or exists (select 1 from public.monitor_refused where name = 'fat-1.json') then raise exception 'at most 500 refusals, the newest: %', (select count(*) from public.monitor_refused); end if;
  delete from public.monitor_uploads where name <> 'h-2026-12-07T10.json';
end $$;
set role anon;
do $$ begin
  begin perform count(*) from public.monitor_refused; raise exception 'anon can read refusals'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_upload_problem('a', 'b', '{}', 1); raise exception 'anon can call the check'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- A signed-in customer sees nothing; staff see the upload.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin if (select count(*) from public.monitor_uploads) <> 0 then raise exception 'non-staff can read uploads'; end if;
  if (select count(id) from public.monitor_refused) <> 0 then raise exception 'non-staff can read refusals'; end if; end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin if (select count(*) from public.monitor_uploads) <> 1 then raise exception 'staff should see one upload'; end if;
  if (select count(id) from public.monitor_refused) <> 500 then raise exception 'staff should see refusals'; end if; end $$;
reset role;

-- An inactive site is refused at once.
update public.monitor_sites set active = false;
set role anon;
do $$ begin perform public.monitor_ingest((select token from t_tok), 'summary', 'z.json', '{}'); raise exception 'inactive site accepted';
exception when sqlstate '28000' then null; end $$;
reset role;
select 'monitor tests passed' as result;
