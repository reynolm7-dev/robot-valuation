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

-- Whether alert emails can reach customers: true once Halberd's own sending address (alert_from, on a domain verified
-- in Resend) and the Resend key are in Vault. Without alert_from, Resend's test sender only delivers to Halberd itself.
-- Says nothing about the secrets beyond that.
create or replace function public.monitor_email_ready() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'alert_from' and coalesce(decrypted_secret, '') <> '')
     and exists (select 1 from vault.decrypted_secrets where name = 'resend_api_key' and coalesce(decrypted_secret, '') <> '');
$$;
revoke all on function public.monitor_email_ready() from public, anon;
grant execute on function public.monitor_email_ready() to authenticated;

-- Chat and work orders (STA-93). A site's settings may hold hooks: { chat: url, workorder: url }, saved from the app's
-- Settings page. Chat takes a Slack, Google Chat or Microsoft Teams (Workflows) incoming webhook, so alerts reach phones
-- through apps the factory already has. Work order takes any https address that accepts JSON: a Zapier, Make or
-- Pipedream hook that creates a MaintainX, UpKeep, Fiix or Limble work order, or the factory's own system.
-- The host of the chat address must be one of the three apps'; neither address may be an IP address or localhost.
alter table public.monitor_sites add column if not exists hooks_tested_at timestamptz;

-- The host a hook may post to, or null. Only https on the standard port, to a host name on the public internet: a
-- dotted name ending in a letters-only top-level domain, with no trailing dot, so IP addresses in any notation
-- (10.0.0.5, 0x7f.1, 2130706433) and local names (localhost., *.internal) are refused, as are wildcard-DNS services
-- that map a name to any IP (127.0.0.1.nip.io). Names are checked here; where they resolve is checked by the relay
-- (below), just before it sends.
create or replace function public.monitor_hook_host(p_url text) returns text
language plpgsql immutable set search_path = '' as $$
declare v_host text;
begin
  if p_url is null or char_length(p_url) > 500 then return null; end if;
  v_host := lower(substring(p_url from '^https://([A-Za-z0-9.-]+)(:443)?([/?#]|$)'));
  if v_host is null
     or v_host !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
     or v_host ~ '(^|\.)(localhost|local|internal|localdomain|lan|home|corp|intranet|arpa|test|invalid|onion)$'
     or v_host ~ '(^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me|traefik\.me|vcap\.me)$'
  then return null; end if;
  return v_host;
end $$;
create or replace function public.monitor_chat_kind(p_url text) returns text
language sql immutable set search_path = '' as $$
  select case
    when public.monitor_hook_host(p_url) = 'hooks.slack.com' then 'slack'
    when public.monitor_hook_host(p_url) = 'chat.googleapis.com' then 'gchat'
    when public.monitor_hook_host(p_url) ~ '(\.webhook\.office\.com|\.logic\.azure\.com|\.powerplatform\.com)$' then 'teams'
  end
$$;

-- Work orders go out through the hook-relay Edge Function (supabase/functions/hook-relay), not straight from the
-- database. pg_net follows redirects and can't see where a name resolves, so a public address could pass the
-- database's request on to an internal one. The relay refuses a name that resolves to a private or reserved address,
-- never follows a redirect and runs outside the database's network. The database queues the request here and asks
-- the relay to send it; the relay claims each row once, within 10 minutes, with the service role. Rows go after 7 days.
-- Chat posts still go straight out: their hosts can only be Slack's, Google's or Microsoft's.
-- Once, after deploying the function:
--   select vault.create_secret('https://<project ref>.supabase.co/functions/v1/hook-relay', 'hook_relay_url');
-- Without it, work orders are not sent.
create table if not exists public.monitor_hook_outbox (
  id         bigint generated always as identity primary key,
  site_id    uuid not null references public.monitor_sites (id) on delete cascade,
  url        text not null,
  body       jsonb not null,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  status     int,
  error      text
);
alter table public.monitor_hook_outbox enable row level security;
revoke all on public.monitor_hook_outbox from anon, authenticated;

-- For the relay only: hands over a queued request once, or null.
create or replace function public.monitor_hook_claim(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  update public.monitor_hook_outbox set claimed_at = now()
   where id = p_id and claimed_at is null and created_at > now() - interval '10 minutes'
  returning jsonb_build_object('url', url, 'body', body) into v;
  return v;
end $$;
revoke all on function public.monitor_hook_claim(bigint) from public, anon, authenticated;
grant execute on function public.monitor_hook_claim(bigint) to service_role;

-- For the relay only: what happened to a claimed request (the HTTP status, or why it wasn't sent).
create or replace function public.monitor_hook_done(p_id bigint, p_status int, p_error text) returns void
language sql security definer set search_path = '' as $$
  update public.monitor_hook_outbox set status = p_status, error = left(p_error, 300)
   where id = p_id and claimed_at is not null and status is null and error is null
$$;
revoke all on function public.monitor_hook_done(bigint, int, text) from public, anon, authenticated;
grant execute on function public.monitor_hook_done(bigint, int, text) to service_role;

-- Posts one alert to the site's chat and work order hooks. Returns how many it posted. Never raises.
-- p_which: 'both', or 'chat' or 'workorder' alone (rules.sql picks one per rule).
drop function if exists public.monitor_send_hooks(uuid, text, text, jsonb);
create or replace function public.monitor_send_hooks(p_site uuid, p_subject text, p_text text, p_detail jsonb, p_which text default 'both') returns int
language plpgsql security definer set search_path = '' as $$
declare v_hooks jsonb; v_chat text; v_wo text; v_kind text; v_msg text; v_n int := 0; v_relay text; v_id bigint;
begin
  select settings -> 'hooks' into v_hooks from public.monitor_sites where id = p_site;
  v_chat := v_hooks ->> 'chat'; v_wo := v_hooks ->> 'workorder';
  v_kind := public.monitor_chat_kind(v_chat);
  v_msg := left(p_subject, 150) || E'\n' || left(p_text, 2500);
  if v_kind is not null and p_which in ('both', 'chat') then
    perform net.http_post(url := v_chat, headers := jsonb_build_object('Content-Type', 'application/json'),
      body := case v_kind
        when 'teams' then jsonb_build_object('type', 'message', 'attachments', jsonb_build_array(jsonb_build_object(
          'contentType', 'application/vnd.microsoft.card.adaptive', 'content', jsonb_build_object(
            '$schema', 'http://adaptivecards.io/schemas/adaptive-card.json', 'type', 'AdaptiveCard', 'version', '1.4',
            'body', jsonb_build_array(
              jsonb_build_object('type', 'TextBlock', 'text', left(p_subject, 150), 'weight', 'Bolder', 'wrap', true),
              jsonb_build_object('type', 'TextBlock', 'text', left(p_text, 2500), 'wrap', true))))))
        else jsonb_build_object('text', v_msg) end);
    v_n := v_n + 1;
  end if;
  select decrypted_secret into v_relay from vault.decrypted_secrets where name = 'hook_relay_url';
  if public.monitor_hook_host(v_wo) is not null and v_relay is not null and p_which in ('both', 'workorder') then
    delete from public.monitor_hook_outbox where created_at < now() - interval '7 days';
    insert into public.monitor_hook_outbox (site_id, url, body)
    values (p_site, v_wo, jsonb_build_object('source', 'Halberd', 'event', 'act_now', 'title', left(p_subject, 150),
        'description', left(p_text, 4000), 'priority', 'high') || coalesce(p_detail, '{}'::jsonb))
    returning id into v_id;
    perform net.http_post(url := v_relay, body := jsonb_build_object('id', v_id),
      headers := jsonb_build_object('Content-Type', 'application/json'), timeout_milliseconds := 20000);
    v_n := v_n + 1;
  end if;
  return v_n;
exception when others then
  return v_n;
end $$;
revoke all on function public.monitor_send_hooks(uuid, text, text, jsonb, text) from public, anon, authenticated;

-- For a site member, from the Settings page: posts a test to the hooks saved for the site. Returns how many it posted.
create or replace function public.monitor_test_hooks(p_site uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  -- One test a minute for each site, so the button can't be used to send requests in bulk.
  update public.monitor_sites set hooks_tested_at = now()
   where id = p_site and (hooks_tested_at is null or hooks_tested_at < now() - interval '1 minute') returning name into v_name;
  if v_name is null then raise exception 'one test a minute: try again shortly' using errcode = '54000'; end if;
  return public.monitor_send_hooks(p_site, format('Halberd test: %s', v_name),
    'A test from the Settings page. Act now alerts for this site will arrive here. Halberd only reads the robots'' data.',
    jsonb_build_object('event', 'test', 'site', v_name));
end $$;
revoke all on function public.monitor_test_hooks(uuid) from public, anon;
grant execute on function public.monitor_test_hooks(uuid) to authenticated;

-- Which robot an upload (p_body) is from, as people know it. One rule for alerts, rules (rules.sql) and the API (api.sql):
--   called      the name given in the app, else its name on the register, else model and serial number, as the app shows it
--   full_name   the same, with the model and the serial number it sent, for finding it on the floor
--   alias       what settings know it by: its first controller's serial number, so a new controller is still the same robot
--   machine_id  its ID on the register; null when nobody linked it, or the site has no register
-- Never raises: an alert must not be lost over a name.
create or replace function public.monitor_robot_known(p_site uuid, p_body jsonb, out called text, out full_name text, out alias text, out machine_id text)
language plpgsql stable security definer set search_path = '' as $$
declare v_serial text := left(p_body #>> '{robot,serial}', 120); v_plain text; v_at timestamptz; v_named text;
begin
  v_plain := coalesce(nullif(trim(concat_ws(' ', p_body #>> '{robot,model}', v_serial)), ''), 'Robot');
  called := v_plain; full_name := v_plain; alias := v_serial;
  begin
    -- An hourly summary says when it began, a stop when it happened, in seconds.
    v_at := coalesce((p_body ->> 'periodFrom')::timestamptz, to_timestamp((p_body ->> 'at')::double precision));
    if to_regclass('public.monitor_machine_links') is not null then
      select m.id, m.alias, m.name into machine_id, alias, v_named
        from public.monitor_machine_links l join public.monitor_machines m on m.id = l.machine_id
       where l.site_id = p_site and l.source = 'controller' and not l.wrong and l.name = coalesce(v_serial, '')
         and v_at >= coalesce(l.from_at, '-infinity') and v_at < coalesce(l.to_at, 'infinity');
      if not found then alias := v_serial; end if;
    end if;
  exception when others then machine_id := null; alias := v_serial; v_named := null;
  end;
  begin
    v_named := coalesce((select nullif(btrim(regexp_replace(s.settings #>> array['robots', alias, 'name'], '\s+', ' ', 'g')), '') from public.monitor_sites s where s.id = p_site), v_named);
  exception when others then null;
  end;
  if v_named is not null then
    called := left(v_named, 80);
    if called <> v_plain and v_plain <> 'Robot' then full_name := format('%s (%s)', called, v_plain); else full_name := called; end if;
  end if;
end $$;
revoke all on function public.monitor_robot_known(uuid, jsonb) from public, anon, authenticated;

-- Runs on every new upload. Only summaries with Act now findings on the three checks above send anything.
create or replace function public.monitor_alert_on_upload() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_site record; k record; f jsonb; v_check text; v_key text; v_subject text; v_id bigint;
  v_ids bigint[] := '{}'; v_checks text[] := '{}'; v_lines text[] := '{}'; v_hooked int := 0;
  v_day date := (now() at time zone 'Europe/Dublin')::date;
begin
  if new.kind <> 'summary' or jsonb_typeof(new.body -> 'findings') is distinct from 'array' then return new; end if;
  select id, name, contact_email into v_site from public.monitor_sites where id = new.site_id;
  select * into k from public.monitor_robot_known(new.site_id, new.body);
  -- Not its name: a new name or a new controller the same day is still the same robot.
  v_key := coalesce(nullif(trim(concat_ws(' ', new.body #>> '{robot,model}', k.alias)), ''), 'Robot');
  -- Each check not yet emailed today for this robot. One cause (a heavier part) often trips several joints at once,
  -- so they go in one email.
  for f in select * from jsonb_array_elements(new.body -> 'findings') loop
    v_check := left(f ->> 'check', 60);
    continue when f ->> 'level' is distinct from 'act'
      or not (v_check like '% joint current' or v_check in ('Joint temperature', 'Safety stops'));
    insert into public.monitor_alerts (site_id, key, subject, sent_to)
    values (new.site_id, format('act|%s|%s|%s', v_key, v_check, v_day), '', case when v_site.contact_email is null then 1 else 2 end)
    on conflict (site_id, key) do nothing returning id into v_id;
    continue when v_id is null;   -- already sent today
    v_ids := v_ids || v_id; v_checks := v_checks || v_check;
    v_lines := v_lines || format('- %s: %s', v_check, left(f ->> 'detail', 300));
  end loop;
  if cardinality(v_ids) = 0 then return new; end if;
  v_subject := format('Act now: %s%s, %s (%s)', v_checks[1],
    case cardinality(v_checks) when 1 then '' when 2 then ' and 1 more' else format(' and %s more', cardinality(v_checks) - 1) end,
    k.called, v_site.name);
  update public.monitor_alerts set subject = v_subject where id = any(v_ids);
  v_hooked := public.monitor_send_hooks(new.site_id, v_subject, concat_ws(E'\n', format('%s at %s:', k.full_name, v_site.name), array_to_string(v_lines, E'\n')),
    jsonb_build_object('site', v_site.name, 'robot', k.called, 'serial', new.body #>> '{robot,serial}', 'checks', to_jsonb(v_checks), 'hour_from', new.body ->> 'periodFrom'));
  if not public.monitor_send_email(v_site.contact_email, v_subject, concat_ws(E'\n',
    format('%s at %s needs action. In the hour starting %s (UTC):', k.full_name, v_site.name,
      left(replace(new.body ->> 'periodFrom', 'T', ' '), 16)),
    '',
    array_to_string(v_lines, E'\n'),
    '',
    'Check it at the next safe stop. If it''s expected (for example a heavier part was introduced on purpose), reply',
    'to this email and we''ll take it into account. You''ll get at most one email a day for each check on this robot.',
    '',
    'Halberd only reads the robot''s data. It never sends the robot a command.'))
  and v_hooked = 0 then delete from public.monitor_alerts where id = any(v_ids); end if;   -- not sent anywhere: don't count it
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
