-- Email alerts for robot monitoring (STA-64). Run after monitor.sql, in the Supabase SQL editor. Safe to re-run.
--
-- 1. Act now: when a site's hourly summary arrives with an Act now finding on a joint's current, a joint's
--    temperature or safety stops, the factory's contact and Halberd get an email. At most one a day (Irish time) per
--    robot and check. The monitor on the factory's PC works out the findings with monitor/rules.mjs, the same rules
--    as the weekly report.
-- 2. Quiet site: when an active site has sent nothing for 2 hours, Halberd gets one email (not the factory). A job
--    checks every 15 minutes.
--
-- Emails go through Resend. The API key and Halberd's address are kept in Supabase Vault, never in this file:
--   select vault.create_secret('re_...', 'resend_api_key');
--   select vault.create_secret('you@example.com', 'alert_email');
--   select vault.create_secret('Halberd alerts <alerts@your-domain>', 'alert_from');   -- once a domain is verified
-- Without alert_from, emails come from onboarding@resend.dev, which Resend only delivers to your own Resend account's
-- address: factory contacts get nothing until a domain is verified in Resend.
--
-- A factory's contact:   update public.monitor_sites set contact_email = 'maintenance@factory.ie' where name = 'cell-3';
-- Check it all works:    select public.monitor_test_alert();
--   then, a few seconds later:  select id, status_code, content, error_msg from net._http_response order by id desc limit 5;
--   (200 means Resend accepted it; 403 or 422 usually means the from address or the recipient isn't allowed yet.)
-- Sent alerts:           select * from public.monitor_alerts order by sent_at desc;

create extension if not exists pg_net with schema extensions;

alter table public.monitor_sites add column if not exists contact_email text
  check (contact_email is null or (char_length(contact_email) <= 254 and contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'));

-- One row per email sent. The unique key is what limits it to once a day per robot and check, and once per quiet spell.
create table if not exists public.monitor_alerts (
  id         bigint generated always as identity primary key,
  site_id    uuid not null references public.monitor_sites (id) on delete cascade,
  key        text not null,
  subject    text not null,
  sent_to    int not null,
  sent_at    timestamptz not null default now(),
  unique (site_id, key)
);
alter table public.monitor_alerts enable row level security;
revoke all on public.monitor_alerts from anon, authenticated;
grant select on public.monitor_alerts to authenticated;
drop policy if exists "monitor_alerts: staff read" on public.monitor_alerts;
create policy "monitor_alerts: staff read" on public.monitor_alerts for select to authenticated using (public.is_staff());

-- Sends one email through Resend. Returns false (and sends nothing) if the key or Halberd's address isn't in Vault.
-- Never raises: an alert must never block an upload.
create or replace function public.monitor_send_email(p_to text, p_subject text, p_text text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_key text; v_assay text; v_from text; v_to jsonb;
begin
  select decrypted_secret into v_key   from vault.decrypted_secrets where name = 'resend_api_key';
  select decrypted_secret into v_assay from vault.decrypted_secrets where name = 'alert_email';
  select decrypted_secret into v_from  from vault.decrypted_secrets where name = 'alert_from';
  if v_key is null or v_assay is null then return false; end if;
  v_to := case when p_to is null or lower(p_to) = lower(v_assay) then jsonb_build_array(v_assay) else jsonb_build_array(p_to) end;
  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := jsonb_strip_nulls(jsonb_build_object('from', coalesce(v_from, 'Halberd alerts <onboarding@resend.dev>'), 'to', v_to,
      'bcc', case when v_to <> jsonb_build_array(v_assay) then jsonb_build_array(v_assay) end,
      'reply_to', v_assay, 'subject', left(p_subject, 150), 'text', p_text)));
  return true;
exception when others then
  return false;
end $$;
revoke all on function public.monitor_send_email(text, text, text) from public, anon, authenticated;

-- Runs on every new upload. Only summaries with Act now findings on the three checks above send anything.
create or replace function public.monitor_alert_on_upload() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_site record; f jsonb; v_check text; v_robot text; v_subject text; v_id bigint;
  v_ids bigint[] := '{}'; v_checks text[] := '{}'; v_lines text[] := '{}';
  v_day date := (now() at time zone 'Europe/Dublin')::date;
begin
  if new.kind <> 'summary' or jsonb_typeof(new.body -> 'findings') is distinct from 'array' then return new; end if;
  select id, name, contact_email into v_site from public.monitor_sites where id = new.site_id;
  v_robot := coalesce(nullif(trim(concat_ws(' ', new.body #>> '{robot,model}', new.body #>> '{robot,serial}')), ''), 'Robot');
  -- Each check not yet emailed today for this robot. One cause (a heavier part) often trips several joints at once,
  -- so they go in one email.
  for f in select * from jsonb_array_elements(new.body -> 'findings') loop
    v_check := left(f ->> 'check', 60);
    continue when f ->> 'level' is distinct from 'act'
      or not (v_check like '% joint current' or v_check in ('Joint temperature', 'Safety stops'));
    insert into public.monitor_alerts (site_id, key, subject, sent_to)
    values (new.site_id, format('act|%s|%s|%s', v_robot, v_check, v_day), '', case when v_site.contact_email is null then 1 else 2 end)
    on conflict (site_id, key) do nothing returning id into v_id;
    continue when v_id is null;   -- already sent today
    v_ids := v_ids || v_id; v_checks := v_checks || v_check;
    v_lines := v_lines || format('- %s: %s', v_check, left(f ->> 'detail', 300));
  end loop;
  if cardinality(v_ids) = 0 then return new; end if;
  v_subject := format('Act now: %s%s, %s (%s)', v_checks[1],
    case cardinality(v_checks) when 1 then '' when 2 then ' and 1 more' else format(' and %s more', cardinality(v_checks) - 1) end,
    v_robot, v_site.name);
  update public.monitor_alerts set subject = v_subject where id = any(v_ids);
  if not public.monitor_send_email(v_site.contact_email, v_subject, concat_ws(E'\n',
    format('%s at %s needs action. In the hour starting %s (UTC):', v_robot, v_site.name,
      left(replace(new.body ->> 'periodFrom', 'T', ' '), 16)),
    '',
    array_to_string(v_lines, E'\n'),
    '',
    'Check it at the next safe stop. If it''s expected (for example a heavier part was introduced on purpose), reply',
    'to this email and we''ll take it into account. You''ll get at most one email a day for each check on this robot.',
    '',
    'Halberd only reads the robot''s data. It never sends the robot a command.'))
  then delete from public.monitor_alerts where id = any(v_ids); end if;   -- not sent: don't count it
  return new;
exception when others then
  return new;   -- never lose an upload because an alert failed
end $$;
revoke all on function public.monitor_alert_on_upload() from public, anon, authenticated;
drop trigger if exists monitor_alert_on_upload on public.monitor_uploads;
create trigger monitor_alert_on_upload after insert on public.monitor_uploads
  for each row execute function public.monitor_alert_on_upload();

-- Emails Halberd about each active site that has uploaded before but nothing for 2 hours. Once per quiet spell.
-- Returns how many emails it sent.
create or replace function public.monitor_check_quiet() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; v_n int := 0; v_id bigint; v_subject text;
begin
  for r in
    select s.id, s.name, max(u.received_at) as last_at
      from public.monitor_sites s join public.monitor_uploads u on u.site_id = s.id
     where s.active group by s.id, s.name
    having max(u.received_at) < now() - interval '2 hours'
  loop
    v_subject := format('Site quiet: %s has sent nothing since %s UTC', r.name, to_char(r.last_at at time zone 'UTC', 'DD Mon HH24:MI'));
    insert into public.monitor_alerts (site_id, key, subject, sent_to)
    values (r.id, 'quiet|' || to_char(r.last_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), v_subject, 1)
    on conflict (site_id, key) do nothing returning id into v_id;
    continue when v_id is null;
    if public.monitor_send_email(null, v_subject, concat_ws(E'\n',
      format('The monitor at %s last uploaded at %s UTC.', r.name, to_char(r.last_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI')),
      'Usually the PC is off or asleep, or its network is down. Its files wait in the outbox and arrive once it''s back.',
      'This email goes to Halberd only. You''ll get another only if the site sends something and then goes quiet again.'))
    then v_n := v_n + 1; else delete from public.monitor_alerts where id = v_id; end if;
  end loop;
  return v_n;
end $$;
revoke all on function public.monitor_check_quiet() from public, anon, authenticated;

-- For you, in the SQL editor: sends one test email to Halberd's address.
create or replace function public.monitor_test_alert() returns text
language plpgsql security definer set search_path = '' as $$
begin
  if public.monitor_send_email(null, 'Halberd alerts: test email',
       'This is a test from public.monitor_test_alert(). If you can read it, alerts can reach you.')
  then return 'queued: check net._http_response in a few seconds';
  else return 'not sent: resend_api_key or alert_email is missing from Vault'; end if;
end $$;
revoke all on function public.monitor_test_alert() from public, anon, authenticated;

-- The quiet-site check every 15 minutes (pg_cron; on Supabase also under Integrations, Cron).
create extension if not exists pg_cron;
select cron.schedule('monitor-quiet-sites', '*/15 * * * *', 'select public.monitor_check_quiet()');
