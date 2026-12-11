-- Tests for jobs.sql. Runs after sites.test.sql ('Self serve A' with member ...a1). Uses its own robot serial.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_job (site uuid, token text);
grant all on t_job to authenticated, anon;
insert into t_job (site) select id from public.monitor_sites where name = 'Self serve A';

-- Three hours of a robot making a part a minute, the last hour ending an hour ago, and two jobs on it.
insert into public.monitor_uploads (site_id, kind, name, body, bytes)
select (select site from t_job), 'summary', 'jobtest-' || k, jsonb_build_object('robot', jsonb_build_object('serial', 'JOBTEST1'),
  'periodFrom', to_char((h0 at time zone 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'periodTo', to_char(((h0 + interval '1 hour') at time zone 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'summary', jsonb_build_object('cycles', (select jsonb_agg(jsonb_build_array(extract(epoch from h0) + m * 60, 55)) from generate_series(0, 59) m))), 100
from (select k, date_trunc('hour', now()) - make_interval(hours => 4 - k) as h0 from generate_series(0, 2) k) x;
update public.monitor_sites set settings = coalesce(settings, '{}') || jsonb_build_object('partsPerCycle', 2, 'jobs', jsonb_build_array(
  jsonb_build_object('id', 'j1', 'name', 'Valve bodies', 'customer', 'Order 1', 'qty', 1000, 'robot', 'JOBTEST1',
    'start', to_char((date_trunc('hour', now()) - interval '5 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI'), 'due', to_char(now() + interval '2 days', 'YYYY-MM-DD')),
  jsonb_build_object('id', 'j2', 'name', 'Caps', 'qty', 100, 'robot', 'JOBTEST1', 'start', to_char(now() - interval '1 day', 'YYYY-MM-DD'), 'due', '2020-01-01')))
 where id = (select site from t_job);

-- A member makes a link; a non-member and anon can't; an unknown job is refused.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
update t_job set token = public.monitor_share_job(site, 'j1', 7);
do $$ begin
  assert (select token from t_job) ~ '^[0-9a-f]{64}$', 'token';
  begin perform public.monitor_share_job((select site from t_job), 'nope'); raise exception 'unknown job shared';
  exception when sqlstate '22023' then null; end;
  begin perform public.monitor_share_job((select site from t_job), 'j1', 365); raise exception 'a year-long link';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ begin
  begin perform public.monitor_share_job((select site from t_job), 'j1'); raise exception 'non-member shared';
  exception when sqlstate '42501' then null; end;
end $$;
reset role;

-- Anyone with the link sees the job, counted live; nothing about robots; a wrong token sees nothing.
set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ declare v jsonb := public.monitor_shared_job((select token from t_job)); begin
  assert v ->> 'name' = 'Valve bodies' and v ->> 'factory' = 'Self serve A', 'job: ' || v::text;
  assert (v ->> 'made')::int = 360, 'made 180 cycles x 2: ' || v::text;
  assert (v ->> 'rate')::int = 2160, 'rate over 4 hours: ' || v::text;
  assert v ->> 'status' = 'ontime', 'on time: ' || v::text;
  assert v::text not like '%JOBTEST1%', 'robot serial leaked';
  assert public.monitor_shared_job('nope') is null and public.monitor_shared_job(null) is null, 'bad token';
  assert public.monitor_shared_job((select token from t_job)) = v, 'second load within a minute differs';
end $$;
reset role;
-- The second load is answered from the cache: new robot data doesn't show until the minute is up.
insert into public.monitor_uploads (site_id, kind, name, body, bytes)
select site_id, kind, 'jobtest-extra.json', body, bytes from public.monitor_uploads where name like 'jobtest-%' limit 1;
do $$ begin
  assert (public.monitor_shared_job((select token from t_job)) ->> 'made')::int = 360, 'cache not used';
  update public.monitor_job_shares set cached_at = now() - interval '2 minutes';
  assert (public.monitor_shared_job((select token from t_job)) ->> 'made')::int > 360, 'stale cache kept';
end $$;
delete from public.monitor_uploads where name = 'jobtest-extra.json';
update public.monitor_job_shares set cached_at = null;
set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin perform count(*) from public.monitor_job_shares; raise exception 'anon read the shares';
  exception when insufficient_privilege then null; end;
  begin perform public.monitor_share_job((select site from t_job), 'j1'); raise exception 'anon shared';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- A late job reads behind; ending the links (or removing the job) closes them.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare t text := public.monitor_share_job((select site from t_job), 'j2'); v jsonb; begin
  v := public.monitor_shared_job(t);
  assert v ->> 'status' = 'done' or v ->> 'status' = 'behind', 'past due: ' || v::text;
  assert public.monitor_unshare_job((select site from t_job), 'j2') = 1, 'unshare';
  assert public.monitor_shared_job(t) is null, 'ended link still works';
end $$;
reset role;
update public.monitor_sites set settings = settings - 'jobs' where id = (select site from t_job);
do $$ begin assert public.monitor_shared_job((select token from t_job)) is null, 'removed job still shown'; end $$;
delete from public.monitor_uploads where name like 'jobtest-%';
\echo ' jobs.sql: all tests passed'
