-- Tests for sites.sql: a user adds their own site, gets its token once, and only members save its settings.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'maint@factory.ie'),
  ('00000000-0000-0000-0000-0000000000a2', 'other@else.ie') on conflict do nothing;
create temp table t_site (r jsonb);
grant all on t_site to authenticated;

set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare r jsonb; v_token text;
begin
  r := public.monitor_create_my_site('  Self serve A  ');
  insert into t_site values (r);
  if length(r->>'token') <> 64 then raise exception 'no token returned'; end if;
  if (select name from public.monitor_sites where id = (r->>'id')::uuid) <> 'Self serve A' then raise exception 'creator cannot see own site'; end if;
  if (select contact_email from public.monitor_sites where id = (r->>'id')::uuid) <> 'maint@factory.ie' then raise exception 'contact not set'; end if;
  perform public.monitor_save_settings((r->>'id')::uuid, '{"priceEurPerKwh": 0.3}');
  if (select settings->>'priceEurPerKwh' from public.monitor_sites where id = (r->>'id')::uuid) <> '0.3' then raise exception 'settings not saved'; end if;
  begin perform public.monitor_save_settings((r->>'id')::uuid, '[1]'); raise exception 'array accepted';
  exception when sqlstate '22023' then null; end;
  begin perform public.monitor_create_my_site('Self serve A'); raise exception 'duplicate name accepted';
  exception when sqlstate '23505' then null; end;
  begin perform public.monitor_create_my_site('x'); raise exception 'short name accepted';
  exception when sqlstate '22023' then null; end;
  perform public.monitor_create_my_site('Self serve ' || n) from generate_series(2, 5) n;
  begin perform public.monitor_create_my_site('Self serve 6'); raise exception 'sixth site accepted';
  exception when sqlstate '54000' then null; end;
end $$;
reset role;

-- The token works for uploads; another user can neither see the site nor save its settings.
do $$ begin
  if public.monitor_ingest((select r->>'token' from t_site), 'summary', 'summary-x.json', '{}') <> 'stored' then raise exception 'token does not upload'; end if;
end $$;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ begin
  if exists (select 1 from public.monitor_sites where name like 'Self serve%') then raise exception 'other user sees the site'; end if;
  begin perform public.monitor_save_settings((select (r->>'id')::uuid from t_site), '{}'); raise exception 'other user saved settings';
  exception when sqlstate '42501' then null; end;
end $$;
reset role;
set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin perform public.monitor_create_my_site('Anon site'); raise exception 'anon created a site';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'sites.sql: all tests passed' as result;
