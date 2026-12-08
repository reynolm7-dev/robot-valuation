-- Tests for online.sql: members see only their own sites; share links work for one report until they expire.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000f1'), ('00000000-0000-0000-0000-0000000000f2'),
  ('00000000-0000-0000-0000-0000000000f3') on conflict do nothing;
update public.profiles set is_staff = true where id = '00000000-0000-0000-0000-0000000000f3';
select public.monitor_new_site('Online A'), public.monitor_new_site('Online B') \gset
insert into public.monitor_site_members (site_id, user_id)
  select id, '00000000-0000-0000-0000-0000000000f1' from public.monitor_sites where name = 'Online A';
insert into public.monitor_site_members (site_id, user_id)
  select id, '00000000-0000-0000-0000-0000000000f2' from public.monitor_sites where name = 'Online B';
insert into public.monitor_uploads (site_id, kind, name, body, bytes)
  select id, 'summary', 'summary-' || replace(name, ' ', '_') || '.json', '{}', 2 from public.monitor_sites where name in ('Online A', 'Online B');
insert into public.monitor_reports (site_id, title, week_ending, html)
  select id, 'Weekly robot health report', '2027-01-21', '<p>' || name || '</p>' from public.monitor_sites where name in ('Online A', 'Online B');
create temp table t_share (token text);
grant all on t_share to anon, authenticated;

-- A member of A sees A only, never a token hash, and can share A's report but not B's.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
do $$
declare a bigint; b bigint;
begin
  if (select count(*) from public.monitor_sites) <> 1 or (select name from public.monitor_sites) <> 'Online A' then raise exception 'member sees other sites'; end if;
  if (select count(*) from public.monitor_uploads) <> 1 then raise exception 'member sees other uploads'; end if;
  if (select count(*) from public.monitor_reports) <> 1 then raise exception 'member sees other reports'; end if;
  if (select count(*) from public.monitor_site_members) <> 1 then raise exception 'member sees other members'; end if;
  begin perform token_sha256 from public.monitor_sites; raise exception 'member can read token hash';
  exception when insufficient_privilege then null; end;
  begin insert into public.monitor_reports (site_id, title, week_ending, html) select id, 'x', '2027-01-01', 'x' from public.monitor_sites;
    raise exception 'member can add reports'; exception when insufficient_privilege then null; end;
  begin insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000f2' from public.monitor_sites;
    raise exception 'member can add members'; exception when insufficient_privilege then null; end;
  begin perform count(*) from public.monitor_shares; raise exception 'member can read share hashes';
  exception when insufficient_privilege then null; end;
  select id into a from public.monitor_reports;
  insert into t_share values (public.monitor_share_report(a, 30));
  reset role;
  select r.id into b from public.monitor_reports r join public.monitor_sites s on s.id = r.site_id where s.name = 'Online B';
  set role authenticated;
  begin perform public.monitor_share_report(b, 30); raise exception 'member shared another site''s report';
  exception when sqlstate '42501' then null; end;
  begin perform public.monitor_share_report(a, 365); raise exception 'year-long link accepted';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;

-- Anyone with the link sees that report; a wrong or expired link sees nothing.
set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if (select html from public.monitor_shared_report((select token from t_share))) <> '<p>Online A</p>' then raise exception 'shared link failed'; end if;
  if exists (select 1 from public.monitor_shared_report('nope')) then raise exception 'wrong token worked'; end if;
  begin perform count(*) from public.monitor_reports; raise exception 'anon can read reports';
  exception when insufficient_privilege then null; end;
  begin perform public.monitor_share_report(1, 30); raise exception 'anon can share';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.monitor_shares set expires_at = now() - interval '1 minute';
set role anon;
do $$ begin
  if exists (select 1 from public.monitor_shared_report((select token from t_share))) then raise exception 'expired link worked'; end if;
end $$;
reset role;

-- Unsharing ends the link; staff see every site.
update public.monitor_shares set expires_at = now() + interval '1 day';
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
do $$ begin
  if public.monitor_unshare_report((select id from public.monitor_reports)) <> 1 then raise exception 'unshare count'; end if;
  if exists (select 1 from public.monitor_shared_report((select token from t_share))) then raise exception 'link works after unsharing'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f3', false);
do $$ begin
  if (select count(*) from public.monitor_sites where name like 'Online %') <> 2 then raise exception 'staff should see every site'; end if;
end $$;
reset role;
\echo ALL ONLINE VIEW TESTS PASSED
