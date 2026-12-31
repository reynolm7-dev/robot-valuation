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
  if public.monitor_ingest((select r->>'token' from t_site), 'summary', 'summary-x.json', '{"v":1,"periodFrom":"2026-12-07T10:00:00Z","periodTo":"2026-12-07T11:00:00Z","summary":null}') <> 'stored' then raise exception 'token does not upload'; end if;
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
-- Alerts to chat and work orders: hooks saved in settings get Act now posts; bad hosts are refused.
do $$ begin
  assert public.monitor_chat_kind('https://hooks.slack.com/services/T0/B0/x') = 'slack', 'slack kind';
  assert public.monitor_chat_kind('https://acme.webhook.office.com/webhookb2/x') = 'teams', 'teams kind';
  assert public.monitor_chat_kind('https://chat.googleapis.com/v1/spaces/x/messages?key=k') = 'gchat', 'gchat kind';
  assert public.monitor_hook_host('http://hooks.slack.com/x') is null, 'plain http accepted';
  assert public.monitor_hook_host('https://10.0.0.5/hook') is null, 'IP address accepted';
  assert public.monitor_hook_host('https://localhost/hook') is null, 'localhost accepted';
  assert public.monitor_hook_host('https://cmms.internal/hook') is null, '.internal accepted';
  assert public.monitor_hook_host('https://api.example.com/wo') = 'api.example.com', 'good host refused';
  assert public.monitor_hook_host('https://localhost./x') is null, 'trailing-dot localhost accepted';
  assert public.monitor_hook_host('https://0x7f.1/x') is null, 'hex IP accepted';
  assert public.monitor_hook_host('https://2130706433/x') is null, 'decimal IP accepted';
  assert public.monitor_hook_host('https://127.0.0.1.nip.io/x') is null, 'wildcard DNS accepted';
  assert public.monitor_hook_host('https://metadata.google.internal./x') is null, 'metadata host accepted';
  assert public.monitor_hook_host('https://api.example.com:5432/x') is null, 'other port accepted';
  assert public.monitor_hook_host('https://api.example.com:443/x') = 'api.example.com', 'port 443 refused';
  assert public.monitor_hook_host('https://acme.webhook.office.com/x?a=1') = 'acme.webhook.office.com', 'Teams refused';
end $$;
truncate net.calls;
insert into vault.decrypted_secrets values ('hook_relay_url', 'https://proj.supabase.co/functions/v1/hook-relay')
  on conflict (name) do update set decrypted_secret = excluded.decrypted_secret;
update public.monitor_sites set settings = jsonb_build_object('hooks', jsonb_build_object(
  'chat', 'https://hooks.slack.com/services/T0/B0/x', 'workorder', 'https://cmms.example.com/api/wo'))
  where id = (select (r->>'id')::uuid from t_site);
insert into public.monitor_uploads (site_id, kind, name, body, bytes)
select (r->>'id')::uuid, 'summary', 'summary-hook.json', jsonb_build_object('robot', jsonb_build_object('model', 'UR10e', 'serial', '20245500999'),
  'periodFrom', '2027-02-01T09:00:00.000Z', 'findings', '[{"check":"Joint temperature","level":"act","detail":"71 C"}]'::jsonb), 1 from t_site;
do $$ declare s jsonb; w jsonb; r jsonb; begin
  select body into s from net.calls where url like 'https://hooks.slack.com/%';
  assert not exists (select 1 from net.calls where url = 'https://cmms.example.com/api/wo'), 'work order posted straight from the database';
  select body into r from net.calls where url = 'https://proj.supabase.co/functions/v1/hook-relay';
  select body into w from public.monitor_hook_outbox where id = (r ->> 'id')::bigint and url = 'https://cmms.example.com/api/wo';
  -- The relay claims a queued request once; a second claim, or one by a signed-in user, gets nothing.
  assert public.monitor_hook_claim((r ->> 'id')::bigint) ->> 'url' = 'https://cmms.example.com/api/wo', 'relay claim';
  assert public.monitor_hook_claim((r ->> 'id')::bigint) is null, 'claimed twice';
  assert not has_function_privilege('authenticated', 'public.monitor_hook_claim(bigint)', 'execute'), 'members can claim';
  assert not has_function_privilege('anon', 'public.monitor_hook_done(bigint, int, text)', 'execute'), 'anyone can mark done';
  assert s ->> 'text' like 'Act now: Joint temperature%', 'slack post: ' || coalesce(s::text, 'none');
  assert w ->> 'event' = 'act_now' and w ->> 'priority' = 'high' and w ->> 'robot' = 'UR10e 20245500999', 'work order post: ' || coalesce(w::text, 'none');
  assert w -> 'checks' = '["Joint temperature"]', 'work order checks: ' || w::text;
end $$;
truncate net.calls;
update public.monitor_sites set settings = '{"hooks":{"chat":"https://acme.webhook.office.com/webhookb2/x","workorder":"https://192.168.1.4/wo"}}'
  where id = (select (r->>'id')::uuid from t_site);
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ begin
  begin perform public.monitor_test_hooks((select (r->>'id')::uuid from t_site)); raise exception 'non-member sent a test';
  exception when sqlstate '42501' then null; end;
end $$;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ begin
  assert public.monitor_test_hooks((select (r->>'id')::uuid from t_site)) = 1, 'test should post to Teams only';
  begin perform public.monitor_test_hooks((select (r->>'id')::uuid from t_site)); raise exception 'second test within a minute';
  exception when sqlstate '54000' then null; end;
  begin perform public.monitor_send_hooks((select (r->>'id')::uuid from t_site), 'x', 'y', '{}'); raise exception 'member called send_hooks directly';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert (select count(*) from net.calls) = 1, 'IP work order hook was posted';
  assert (select body #>> '{attachments,0,contentType}' from net.calls) = 'application/vnd.microsoft.card.adaptive', 'teams card';
end $$;
select 'sites.sql: all tests passed' as result;
