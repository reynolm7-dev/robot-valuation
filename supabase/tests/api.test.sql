-- Tests for api.sql. Runs after sites.test.sql, which leaves the site 'Self serve A' with member ...a1, uploads and hooks.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_site as select jsonb_build_object('id', id) as r from public.monitor_sites where name = 'Self serve A';
create temp table t_keys (scope text, r jsonb);
grant all on t_site, t_keys to authenticated, anon;

-- A member makes a read key and a write key; another user and anon can't.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
insert into t_keys select 'read', public.monitor_create_api_key((select (r->>'id')::uuid from t_site), 'Power BI', 'read');
insert into t_keys select 'write', public.monitor_create_api_key((select (r->>'id')::uuid from t_site), 'MES', 'write');
do $$ begin
  assert (select count(*) from jsonb_array_elements(public.monitor_list_api_keys((select (r->>'id')::uuid from t_site)))) = 2, 'list';
  assert (select r->>'key' from t_keys where scope = 'read') ~ '^hb_[0-9a-f]{64}$', 'key format';
  assert public.monitor_list_api_keys((select (r->>'id')::uuid from t_site))::text not like '%' || (select r->>'key' from t_keys where scope = 'read') || '%', 'list shows the key';
  begin perform public.monitor_create_api_key((select (r->>'id')::uuid from t_site), 'x', 'admin'); raise exception 'bad scope accepted';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ begin
  begin perform public.monitor_create_api_key((select (r->>'id')::uuid from t_site), 'x', 'read'); raise exception 'non-member made a key';
  exception when sqlstate '42501' then null; end;
  begin perform public.monitor_revoke_api_key((select (r->>'id')::bigint from t_keys where scope = 'read')); raise exception 'non-member revoked a key';
  exception when sqlstate '42501' then null; end;
end $$;
reset role;
set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin perform public.monitor_create_api_key((select (r->>'id')::uuid from t_site), 'x', 'read'); raise exception 'anon made a key';
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.monitor_api_keys; raise exception 'anon read the key table';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- With the keys, as anon (how another system calls it).
set role anon;
do $$ declare rk text := (select r->>'key' from t_keys where scope = 'read'); wk text := (select r->>'key' from t_keys where scope = 'write'); v jsonb; begin
  v := public.halberd_api(rk, 'site');
  assert v ->> 'name' like 'Self serve%' and v ->> 'scope' = 'read', 'site: ' || v::text;
  assert not (v -> 'settings' ? 'hooks') and (v #>> '{hooks_set,chat}')::boolean, 'hooks hidden: ' || v::text;
  v := public.halberd_api(rk, 'hours', '{"since":"2000-01-01"}');
  assert jsonb_array_length(v -> 'rows') = 2 and v #>> '{rows,1,body,robot,serial}' = '20245500999' and v -> 'next_after_id' = 'null', 'hours: ' || left(v::text, 300);
  assert jsonb_typeof(public.halberd_api(rk, 'alerts') -> 'rows') = 'array', 'alerts';
  begin perform public.halberd_api(rk, 'set_reason', '{"serial":"20245500999","hour_from":"1800000000","reason":2}'); raise exception 'read key wrote';
  exception when sqlstate '42501' then null; end;
  begin perform public.halberd_api('hb_nope', 'site'); raise exception 'bad key read';
  exception when sqlstate '28000' then null; end;
  begin perform public.halberd_api(rk, 'drop_site'); raise exception 'unknown action ran';
  exception when sqlstate '22023' then null; end;

  assert public.halberd_api(wk, 'set_reason', '{"serial":"20245500999","hour_from":"1800000000","reason":2}') ->> 'ok' = 'true', 'set_reason';
  assert public.halberd_api(wk, 'set_cause', '{"stop_id":"42","text":"Fixture loose"}') ->> 'ok' = 'true', 'set_cause';
  v := public.halberd_api(wk, 'reasons');
  assert (v #>> '{reasons,20245500999,1800000000}') = '2' and v #>> '{causes,42,text}' = 'Fixture loose', 'reasons: ' || v::text;
  perform public.halberd_api(wk, 'set_reason', '{"serial":"20245500999","hour_from":"1800000000","reason":null}');
  assert public.halberd_api(wk, 'reasons') #> '{reasons,20245500999,1800000000}' is null, 'reason cleared';
  begin perform public.halberd_api(wk, 'set_reason', '{"serial":"20245500999","hour_from":"1800000000","reason":9}'); raise exception 'bad reason accepted';
  exception when sqlstate '22023' then null; end;
  perform public.halberd_api(wk, 'patch_settings', '{"settings":{"hoursPerWeek":100,"service":{"everyHours":2000}}}');
  v := public.halberd_api(rk, 'site');
  assert (v #>> '{settings,hoursPerWeek}') = '100' and (v #>> '{settings,service,everyHours}') = '2000', 'patch: ' || v::text;
  begin perform public.halberd_api(wk, 'patch_settings', '{"settings":{"token_sha256":"x"}}'); raise exception 'unknown setting accepted';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;

-- Revoked keys stop working.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select public.monitor_revoke_api_key((select (r->>'id')::bigint from t_keys where scope = 'write'));
reset role;
set role anon;
do $$ begin
  begin perform public.halberd_api((select r->>'key' from t_keys where scope = 'write'), 'site'); raise exception 'revoked key worked';
  exception when sqlstate '28000' then null; end;
end $$;
reset role;
select 'api.sql: all tests passed' as result;
