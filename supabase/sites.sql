-- Self-serve sites and site settings, for the online view. Run after online.sql, in the Supabase SQL editor.
-- Safe to re-run.
--
-- * A signed-in user adds their factory from the website: monitor_create_my_site returns the upload token once, for
--   the monitor's config file. The user becomes the site's first member and its alert contact. At most 5 sites each.
-- * Members save the site's settings (shifts, energy price, spare parts, robot names, line order) from the website.
--   They are what site.json holds for the command-line tools; see monitor/README.md.

alter table public.monitor_sites add column if not exists settings jsonb not null default '{}'::jsonb;
alter table public.monitor_sites drop constraint if exists monitor_sites_settings_check;
alter table public.monitor_sites add constraint monitor_sites_settings_check
  check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 64000);
alter table public.monitor_sites add column if not exists created_by uuid references auth.users (id) on delete set null;

-- Members may read the settings too (still never the token hash).
grant select (id, name, active, created_at, contact_email, settings) on public.monitor_sites to authenticated;
-- Halberd's own reporting key finds the site and what it calls its robots; never the token hash.
grant select (id, name, settings) on public.monitor_sites to service_role;

create or replace function public.monitor_save_settings(p_site uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  if jsonb_typeof(p_settings) is distinct from 'object' then raise exception 'settings must be an object' using errcode = '22023'; end if;
  if octet_length(p_settings::text) > 64000 then raise exception 'settings too large' using errcode = '54000'; end if;
  -- The activity log is kept by activity.sql, never in the settings.
  update public.monitor_sites set settings = p_settings - 'activity' where id = p_site;
end $$;
revoke all on function public.monitor_save_settings(uuid, jsonb) from public, anon;
grant execute on function public.monitor_save_settings(uuid, jsonb) to authenticated;

-- Returns { id, token }. The token is shown once; only its hash is kept.
create or replace function public.monitor_create_my_site(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_id uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if char_length(v_name) not between 2 and 80 then raise exception 'Give the site a name of 2 to 80 characters' using errcode = '22023'; end if;
  if (select count(*) from public.monitor_sites where created_by = v_uid) >= 5 then
    raise exception 'You can add up to 5 sites yourself. Email Halberd for more.' using errcode = '54000';
  end if;
  begin
    insert into public.monitor_sites (name, token_sha256, created_by, contact_email)
    values (v_name, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_uid,
            (select u.email from auth.users u where u.id = v_uid and u.email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'A site called "%" already exists. Add your company name, like "Acme, cell 3".', v_name using errcode = '23505';
  end;
  insert into public.monitor_site_members (site_id, user_id) values (v_id, v_uid);
  return jsonb_build_object('id', v_id, 'token', v_token);
end $$;
revoke all on function public.monitor_create_my_site(text) from public, anon;
grant execute on function public.monitor_create_my_site(text) to authenticated;
