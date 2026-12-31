-- API keys: a site member makes a key for another system (a BI tool, an MES, a maintenance system, Zapier).
-- Run after sites.sql and online.sql. Safe to re-run.
--
-- A key belongs to one site and has a scope:
--   read   reads the site, its hourly summaries, its stops and its alerts.
--   write  also writes Halberd's own data for the site: settings, reasons for lost hours, causes of stops.
-- No key, of either scope, can send anything to a robot or a machine: Halberd has no way to do that. The monitor on the
-- factory PC only reads the robot and sends data out.
--
-- The key is shown once when it is made; only its SHA-256 hash is kept. Calls go to one function, halberd_api, with
-- the key, an action and its arguments (see docs/api.md).

create table if not exists public.monitor_api_keys (
  id           bigint generated always as identity primary key,
  site_id      uuid not null references public.monitor_sites (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  scope        text not null check (scope in ('read', 'write')),
  key_sha256   text not null unique check (key_sha256 ~ '^[0-9a-f]{64}$'),
  prefix       text not null,                       -- the first characters, so people can tell keys apart
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create index if not exists monitor_api_keys_site on public.monitor_api_keys (site_id);
alter table public.monitor_api_keys enable row level security;   -- no policies: reached only through the functions below
revoke all on public.monitor_api_keys from anon, authenticated;

-- For a site member: makes a key and returns it once, with its id. At most 10 live keys a site.
create or replace function public.monitor_create_api_key(p_site uuid, p_name text, p_scope text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_key text := 'hb_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); v_id bigint;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  if p_scope not in ('read', 'write') then raise exception 'scope must be read or write' using errcode = '22023'; end if;
  if char_length(v_name) not between 1 and 60 then raise exception 'Give the key a name of up to 60 characters' using errcode = '22023'; end if;
  if (select count(*) from public.monitor_api_keys where site_id = p_site and revoked_at is null) >= 10 then
    raise exception 'A site can have 10 keys. Revoke one you no longer use first.' using errcode = '54000';
  end if;
  insert into public.monitor_api_keys (site_id, name, scope, key_sha256, prefix, created_by)
  values (p_site, v_name, p_scope, encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), left(v_key, 9), auth.uid())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'key', v_key);
end $$;
revoke all on function public.monitor_create_api_key(uuid, text, text) from public, anon;
grant execute on function public.monitor_create_api_key(uuid, text, text) to authenticated;

-- For a site member: the site's keys, without the keys themselves.
create or replace function public.monitor_list_api_keys(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'scope', scope, 'prefix', prefix,
    'created_at', created_at, 'last_used_at', last_used_at) order by created_at desc)
    from public.monitor_api_keys where site_id = p_site and revoked_at is null), '[]'::jsonb);
end $$;
revoke all on function public.monitor_list_api_keys(uuid) from public, anon;
grant execute on function public.monitor_list_api_keys(uuid) to authenticated;

-- For a site member: stops a key working at once.
create or replace function public.monitor_revoke_api_key(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_site uuid;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select site_id into v_site from public.monitor_api_keys where id = p_id and revoked_at is null;
  if v_site is null or not public.is_site_member(v_site) then raise exception 'no such key' using errcode = '42501'; end if;
  update public.monitor_api_keys set revoked_at = now() where id = p_id;
end $$;
revoke all on function public.monitor_revoke_api_key(bigint) from public, anon;
grant execute on function public.monitor_revoke_api_key(bigint) to authenticated;

-- The settings keys a write key may change. Anything else in a patch is refused, so a typo doesn't pass silently.
create or replace function public.monitor_api_settings_keys() returns text[]
language sql immutable set search_path = '' as $$
  select array['timezone', 'shifts', 'unattended', 'partsPerCycle', 'targetCycleSeconds', 'priceEurPerKwh', 'eurPerPart',
    'hoursPerWeek', 'spares', 'robots', 'line', 'service', 'serviceLast', 'reasons', 'causes', 'hooks', 'jobs', 'signoffs']
$$;

-- The one entry point for API keys. Returns jsonb; raises with a plain message on a bad key, action or argument.
--   read:  site, hours { since?, after_id?, limit? }, stops { since?, limit? }, alerts { limit? }
--   write: patch_settings { settings }, set_reason { serial, hour_from, reason }, set_cause { stop_id, text }
create or replace function public.halberd_api(p_key text, p_action text, p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k record; v_args jsonb := coalesce(p_args, '{}'::jsonb); v_settings jsonb; v_out jsonb; v_lim int; v_since timestamptz;
  v_bad text; v_serial text; v_hour text; v_reason jsonb; v_text text;
begin
  select a.id, a.site_id, a.scope into k from public.monitor_api_keys a join public.monitor_sites s on s.id = a.site_id
   where a.revoked_at is null and s.active and a.key_sha256 = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if k.id is null then raise exception 'unknown or revoked key' using errcode = '28000'; end if;
  if jsonb_typeof(v_args) <> 'object' then raise exception 'args must be an object' using errcode = '22023'; end if;
  update public.monitor_api_keys set last_used_at = now() where id = k.id and (last_used_at is null or last_used_at < now() - interval '1 minute');
  v_since := coalesce((v_args ->> 'since')::timestamptz, now() - interval '7 days');
  v_lim := least(greatest(coalesce((v_args ->> 'limit')::int, 500), 1), 1000);

  case p_action
  when 'site' then
    -- Hook addresses are left out: they work as passwords for the chat channel and the work order system.
    select jsonb_build_object('id', id, 'name', name, 'scope', k.scope,
      'settings', coalesce(settings, '{}'::jsonb) - 'hooks' - 'reasons' - 'causes' - 'activity',
      'hooks_set', jsonb_build_object('chat', settings #>> '{hooks,chat}' is not null, 'workorder', settings #>> '{hooks,workorder}' is not null))
      into v_out from public.monitor_sites where id = k.site_id;
    return v_out;
  when 'hours' then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'received_at', received_at, 'machine', case when n.machine_id is not null then jsonb_build_object('id', n.machine_id, 'name', n.called, 'serial', n.alias) end, 'body', body) order by id), '[]'::jsonb) into v_out
      from (select id, received_at, body from public.monitor_uploads
             where site_id = k.site_id and kind = 'summary' and received_at >= v_since and id > coalesce((v_args ->> 'after_id')::bigint, 0)
             order by id limit v_lim) x, lateral public.monitor_robot_known(k.site_id, x.body) n;
    return jsonb_build_object('rows', v_out, 'next_after_id', case when jsonb_array_length(v_out) = v_lim then v_out -> -1 -> 'id' end);
  when 'stops' then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'received_at', received_at, 'machine', case when n.machine_id is not null then jsonb_build_object('id', n.machine_id, 'name', n.called, 'serial', n.alias) end, 'stop', body - 'samples') order by id desc), '[]'::jsonb) into v_out
      from (select id, received_at, body from public.monitor_uploads
             where site_id = k.site_id and kind = 'event' and received_at >= v_since order by id desc limit least(v_lim, 200)) x, lateral public.monitor_robot_known(k.site_id, x.body) n;
    return jsonb_build_object('rows', v_out);
  when 'alerts' then
    select coalesce(jsonb_agg(jsonb_build_object('subject', subject, 'sent_at', sent_at) order by sent_at desc), '[]'::jsonb) into v_out
      from (select subject, sent_at from public.monitor_alerts where site_id = k.site_id order by sent_at desc limit least(v_lim, 200)) x;
    return jsonb_build_object('rows', v_out);
  when 'reasons' then
    select jsonb_build_object('reasons', coalesce(settings -> 'reasons', '{}'::jsonb), 'causes', coalesce(settings -> 'causes', '{}'::jsonb))
      into v_out from public.monitor_sites where id = k.site_id;
    return v_out;
  else null;
  end case;

  if p_action not in ('patch_settings', 'set_reason', 'set_cause') then
    raise exception 'unknown action %', left(coalesce(p_action, ''), 40) using errcode = '22023';
  end if;
  if k.scope <> 'write' then raise exception 'this key can only read' using errcode = '42501'; end if;
  select coalesce(settings, '{}'::jsonb) into v_settings from public.monitor_sites where id = k.site_id for update;

  case p_action
  when 'patch_settings' then
    -- Top-level keys are replaced; a key set to null is removed.
    if jsonb_typeof(v_args -> 'settings') is distinct from 'object' then raise exception 'settings must be an object' using errcode = '22023'; end if;
    select string_agg(x, ', ') into v_bad from jsonb_object_keys(v_args -> 'settings') x where x <> all (public.monitor_api_settings_keys());
    if v_bad is not null then raise exception 'these settings can''t be changed: %', left(v_bad, 200) using errcode = '22023'; end if;
    v_settings := jsonb_strip_nulls(v_settings || (v_args -> 'settings'));
    -- jsonb_strip_nulls also drops nulls deeper down, which settings never rely on.
  when 'set_reason' then
    -- reason: index into the app's reason list (0 Break, 1 Waiting for parts, 2 Changeover, 3 Fault or jam,
    -- 4 Maintenance, 5 No one at the cell, 6 Other), or null to clear it. hour_from: the hour's start, Unix seconds.
    v_serial := v_args ->> 'serial'; v_hour := v_args ->> 'hour_from'; v_reason := v_args -> 'reason';
    if v_serial !~ '^[A-Za-z0-9-]{1,40}$' or v_hour !~ '^[0-9]{9,11}$' then raise exception 'serial and hour_from (Unix seconds) are needed' using errcode = '22023'; end if;
    -- Kept under the name settings know the robot by, whichever controller's number was given (alerts.sql).
    v_serial := coalesce((select n.alias from public.monitor_robot_known(k.site_id, jsonb_build_object('robot', jsonb_build_object('serial', v_serial), 'at', v_hour)) n), v_serial);
    if v_reason is not null and jsonb_typeof(v_reason) <> 'null' and not (jsonb_typeof(v_reason) = 'number' and (v_reason::text)::numeric in (0, 1, 2, 3, 4, 5, 6)) then
      raise exception 'reason must be 0 to 6, or null to clear it' using errcode = '22023'; end if;
    if v_reason is null or jsonb_typeof(v_reason) = 'null' then
      v_settings := v_settings #- array['reasons', v_serial, v_hour];
    else
      v_settings := jsonb_set(v_settings, '{reasons}', coalesce(v_settings -> 'reasons', '{}'::jsonb), true);
      v_settings := jsonb_set(v_settings, array['reasons', v_serial], coalesce(v_settings #> array['reasons', v_serial], '{}'::jsonb), true);
      v_settings := jsonb_set(v_settings, array['reasons', v_serial, v_hour], v_reason, true);
    end if;
  when 'set_cause' then
    v_text := left(btrim(coalesce(v_args ->> 'text', '')), 160);
    if coalesce(v_args ->> 'stop_id', '') !~ '^[A-Za-z0-9._-]{1,60}$' then raise exception 'stop_id is needed' using errcode = '22023'; end if;
    v_settings := jsonb_set(v_settings, '{causes}', coalesce(v_settings -> 'causes', '{}'::jsonb), true);
    v_settings := case when v_text = '' then v_settings #- array['causes', v_args ->> 'stop_id']
      else jsonb_set(v_settings, array['causes', v_args ->> 'stop_id'], jsonb_build_object('text', v_text, 'at', extract(epoch from now())::bigint), true) end;
  end case;

  if octet_length(v_settings::text) > 64000 then raise exception 'settings too large' using errcode = '54000'; end if;
  update public.monitor_sites set settings = v_settings where id = k.site_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.halberd_api(text, text, jsonb) from public;
grant execute on function public.halberd_api(text, text, jsonb) to anon, authenticated;
