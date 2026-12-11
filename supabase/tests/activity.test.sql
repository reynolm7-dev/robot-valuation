-- Tests for activity.sql. Runs after jobs.test.sql ('Self serve A' with member ...a1; ...a2 is not a member).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_act (site uuid);
grant all on t_act to authenticated, anon;
insert into t_act select id from public.monitor_sites where name = 'Self serve A';

-- A member notes changes; who and when come from the server; newest first.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare r record; begin
  perform public.monitor_log_activity((select site from t_act), 'Added job Valve bodies');
  perform public.monitor_log_activity((select site from t_act), '  Signed off the late shift  ');
  select * into r from public.monitor_site_activity((select site from t_act)) limit 1;
  assert r.what = 'Signed off the late shift', 'newest first, trimmed: ' || r.what;
  assert r.who <> '' and r.who not like '%@%', 'who is the name part only: ' || r.who;
  assert r.at between extract(epoch from now())::bigint - 5 and extract(epoch from now())::bigint + 5, 'server time';
  assert (select count(*) from public.monitor_site_activity((select site from t_act))) = 2, 'two entries';
  begin perform public.monitor_log_activity((select site from t_act), '   '); raise exception 'empty entry';
  exception when sqlstate '22023' then null; end;
  -- No one writes, edits or removes entries directly.
  begin perform count(*) from public.monitor_activity; raise exception 'member read the table';
  exception when insufficient_privilege then null; end;
  begin update public.monitor_activity set what = 'x'; raise exception 'member edited the log';
  exception when insufficient_privilege then null; end;
  -- Saving settings can't plant a log in them any more.
  perform public.monitor_save_settings((select site from t_act), '{"activity":[{"who":"Boss","what":"forged","at":1}]}');
end $$;
reset role;
do $$ begin
  assert not (select settings ? 'activity' from public.monitor_sites where id = (select site from t_act)), 'log kept in settings';
end $$;

-- A non-member and anon can neither read nor write it.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ begin
  begin perform public.monitor_site_activity((select site from t_act)); raise exception 'non-member read the log';
  exception when sqlstate '42501' then null; end;
  begin perform public.monitor_log_activity((select site from t_act), 'x'); raise exception 'non-member wrote the log';
  exception when sqlstate '42501' then null; end;
end $$;
reset role;
set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin perform public.monitor_site_activity((select site from t_act)); raise exception 'anon read the log';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- At most 30 a minute; only the last 200 are kept.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ begin
  for i in 1..28 loop perform public.monitor_log_activity((select site from t_act), 'change ' || i); end loop;
  begin perform public.monitor_log_activity((select site from t_act), 'one too many'); raise exception 'no rate limit';
  exception when sqlstate '54000' then null; end;
end $$;
reset role;
update public.monitor_activity set at = at - interval '2 minutes';
insert into public.monitor_activity (site_id, who, what, at)
select (select site from t_act), 'old', 'old ' || g, now() - interval '1 day' from generate_series(1, 250) g;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select public.monitor_log_activity((select site from t_act), 'latest');
reset role;
do $$ begin
  assert (select count(*) from public.monitor_activity where site_id = (select site from t_act)) = 200, 'kept: ' ||
    (select count(*) from public.monitor_activity where site_id = (select site from t_act));
end $$;
\echo ' activity.sql: all tests passed'
