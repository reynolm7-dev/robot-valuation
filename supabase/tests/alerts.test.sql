-- Tests for alerts.sql. Each check raises an exception on failure; the last line prints the result.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
truncate public.monitor_uploads, public.monitor_alerts; delete from public.monitor_sites;
select public.monitor_new_site('cell-3') is not null;
update public.monitor_sites set contact_email = 'maint@factory.example' where name = 'cell-3';
create function pg_temp.up(p_name text, p_findings jsonb, p_kind text default 'summary') returns void language sql as $$
  insert into public.monitor_uploads (site_id, kind, name, body, bytes)
  select id, p_kind, p_name, jsonb_build_object('robot', jsonb_build_object('model', 'UR5e', 'serial', '20235500123'),
    'periodFrom', '2027-01-12T10:00:00.000Z', 'findings', p_findings), 1 from public.monitor_sites where name = 'cell-3' $$;

-- 1. No secrets in Vault: nothing is sent, the upload is still stored
select pg_temp.up('summary-1.json', '[{"check":"Shoulder joint current","level":"act","detail":"3.9 A against 2.9 A (+34%)"}]');
do $$ begin
  assert (select count(*) from net.calls) = 0, 'sent without a key';
  assert (select count(*) from public.monitor_uploads) = 1, 'upload lost';
  assert (select count(*) from public.monitor_alerts) = 0, 'an unsent alert was counted';
  assert public.monitor_test_alert() like 'not sent%', 'test alert without a key';
end $$;

insert into vault.secrets (name, decrypted_secret) values ('resend_api_key', 're_test'), ('alert_email', 'founder@assay.example');

-- 2. An Act now finding emails the factory, with Halberd in copy
select pg_temp.up('summary-2.json', '[{"check":"Shoulder joint current","level":"act","detail":"3.9 A against 2.9 A (+34%)"},
  {"check":"Cycle time","level":"act","detail":"not an alert check"}, {"check":"Joint temperature","level":"watch","detail":"62 C"}]');
do $$ declare c jsonb := (select body from net.calls order by id desc limit 1); begin
  assert (select count(*) from net.calls) = 1, 'expected exactly one email, got ' || (select count(*) from net.calls);
  assert c -> 'to' = '["maint@factory.example"]' and c -> 'bcc' = '["founder@assay.example"]', 'recipients: ' || c::text;
  assert c ->> 'subject' = 'Act now: Shoulder joint current, UR5e 20235500123 (cell-3)', 'subject: ' || (c ->> 'subject');
  assert c ->> 'text' like '%(+34%%)%' and c ->> 'from' like '%onboarding@resend.dev%', 'body: ' || c::text;
  assert (select headers ->> 'Authorization' from net.calls limit 1) = 'Bearer re_test', 'auth header';
end $$;

-- 3. The same check on the same robot the same day: no second email. A different check: one more.
select pg_temp.up('summary-3.json', '[{"check":"Shoulder joint current","level":"act","detail":"again"}]');
select pg_temp.up('summary-4.json', '[{"check":"Safety stops","level":"act","detail":"5 (Protective stop)"}]');
select pg_temp.up('event-1.json', '[{"check":"Safety stops","level":"act","detail":"events never alert"}]', 'event');
select pg_temp.up('summary-5.json', '"not a list"');
do $$ begin
  assert (select count(*) from net.calls) = 2, 'expected 2 emails, got ' || (select count(*) from net.calls);
  assert (select count(*) from public.monitor_alerts) = 2, 'alerts recorded';
end $$;

-- 4. No contact email: Halberd only, no copy
update public.monitor_sites set contact_email = null;
select pg_temp.up('summary-6.json', '[{"check":"Joint temperature","level":"act","detail":"Hottest: Elbow at 72.0 C"}]');
do $$ declare c jsonb := (select body from net.calls order by id desc limit 1); begin
  assert c -> 'to' = '["founder@assay.example"]' and not c ? 'bcc', 'Halberd only: ' || c::text;
end $$;

-- 5. Several Act now checks in one summary: one email listing them
select pg_temp.up('summary-6b.json', '[{"check":"Elbow joint current","level":"act","detail":"+32%"},{"check":"Wrist 1 joint current","level":"act","detail":"+35%"},
  {"check":"Shoulder joint current","level":"act","detail":"already sent today"}]');
do $$ declare c jsonb := (select body from net.calls order by id desc limit 1); begin
  assert (select count(*) from net.calls) = 4, 'expected one more email, got ' || (select count(*) from net.calls);
  assert c ->> 'subject' = 'Act now: Elbow joint current and 1 more, UR5e 20235500123 (cell-3)', 'subject: ' || (c ->> 'subject');
  assert c ->> 'text' like '%- Wrist 1 joint current: +35%%' and c ->> 'text' not like '%already sent%', 'body: ' || (c ->> 'text');
  assert (select count(*) from public.monitor_alerts where subject like '%and 1 more%') = 2, 'both checks recorded';
end $$;

-- 6. Quiet site: one email after 2 hours, not repeated; again after it comes back and goes quiet again
truncate net.calls;
do $$ begin assert public.monitor_check_quiet() = 0, 'site is not quiet yet'; end $$;
update public.monitor_uploads set received_at = now() - interval '3 hours';
do $$ begin
  assert public.monitor_check_quiet() = 1, 'quiet site not reported';
  assert public.monitor_check_quiet() = 0, 'quiet site reported twice';
  assert (select body -> 'to' from net.calls) = '["founder@assay.example"]', 'quiet email goes to Halberd';
end $$;
select pg_temp.up('summary-7.json', '[]');
update public.monitor_uploads set received_at = now() - interval '150 minutes' where name = 'summary-7.json';
update public.monitor_sites set active = true;
do $$ begin assert public.monitor_check_quiet() = 1, 'second quiet spell not reported'; end $$;
update public.monitor_sites set active = false;
update public.monitor_uploads set received_at = now() - interval '5 hours';
do $$ begin assert public.monitor_check_quiet() = 0, 'inactive site reported'; end $$;

-- 7. Test email, and nobody but you can call these
do $$ begin assert public.monitor_test_alert() like 'queued%', 'test alert'; end $$;
set role anon;
do $$ begin
  begin perform public.monitor_check_quiet(); raise exception 'anon could call monitor_check_quiet'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_send_email('x@example.com', 's', 't'); raise exception 'anon could send email'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.monitor_alerts; raise exception 'anon could read alerts'; exception when insufficient_privilege then null; end;
end $$;
reset role;
-- Email readiness: false until alert_from is set; anon can't ask.
set role authenticated;
do $$ begin assert public.monitor_email_ready() = false, 'ready without alert_from'; end $$;
reset role;
insert into vault.secrets (name, decrypted_secret) values ('alert_from', 'Halberd alerts <alerts@example.com>');
set role authenticated;
do $$ begin assert public.monitor_email_ready() = true, 'not ready with alert_from'; end $$;
reset role;
delete from vault.secrets where name = 'alert_from';
set role anon;
do $$ begin
  begin perform public.monitor_email_ready(); raise exception 'anon could check email'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'alerts tests passed';
