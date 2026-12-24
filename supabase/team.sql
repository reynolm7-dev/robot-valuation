-- Roles, invites, spending limits, and a site's data exported or deleted by its owner. Run after records.sql. Safe to
-- re-run. NOT run on the live database: until it is, every member of a site can do everything.
--
--   owner       everything, including who is on the site, invites, export and deletion
--   manager     works the site and approves, up to the amount the owner set; makes API keys
--   technician  works the site: records, settings, comments. Cannot approve
--   viewer      reads only
--
-- Everyone who is already a member becomes an owner, so nobody loses anything. Members added by Halberd staff in the SQL
-- editor are owners too, and staff count as owners. The checks are triggers, so they hold whichever function writes.
-- They act on a signed-in user only: the SQL editor and the API (which has no user, and whose keys only an owner or a
-- manager can make) are left as they were.

alter table public.monitor_site_members add column if not exists role text not null default 'owner';
alter table public.monitor_site_members add column if not exists approve_limit numeric;   -- euro, managers only
alter table public.monitor_site_members drop constraint if exists monitor_site_members_role_ok;
alter table public.monitor_site_members add constraint monitor_site_members_role_ok
  check (role in ('owner', 'manager', 'technician', 'viewer') and (approve_limit is null or approve_limit >= 0));

create table if not exists public.monitor_invites (
  id            bigint generated always as identity primary key,
  site_id       uuid not null references public.monitor_sites (id) on delete cascade,
  code_sha256   text not null unique check (code_sha256 ~ '^[0-9a-f]{64}$'),
  role          text not null check (role in ('owner', 'manager', 'technician', 'viewer')),
  approve_limit numeric check (approve_limit >= 0),
  created_by    uuid references auth.users (id) on delete cascade,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  used_at       timestamptz,
  used_by       uuid references auth.users (id) on delete set null
);
create index if not exists monitor_invites_site on public.monitor_invites (site_id);
alter table public.monitor_invites enable row level security;   -- no policies: reached only through the functions below
revoke all on public.monitor_invites from anon, authenticated;

-- The signed-in user's role on a site; null when they are not on it.
create or replace function public.monitor_role(p_site uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when public.is_staff() then 'owner' else (select m.role from public.monitor_site_members m where m.site_id = p_site and m.user_id = auth.uid()) end
$$;
revoke all on function public.monitor_role(uuid) from public, anon, authenticated;

-- ---- What a role may change -----------------------------------------------------------------------------------------
-- Stops a change by someone whose role does not allow it. A site being deleted takes its rows with it: allowed.
create or replace function public.monitor_team_allow(p_site uuid, p_roles text[]) returns void
language plpgsql stable security definer set search_path = '' as $$
declare v_role text;
begin
  if auth.uid() is null or not exists (select 1 from public.monitor_sites s where s.id = p_site) then return; end if;
  v_role := public.monitor_role(p_site);
  if v_role = any(p_roles) then return; end if;
  raise exception '%', case when v_role = 'viewer' then 'your role on this site can look but not change anything'
    else 'only an owner or a manager can do that' end using errcode = '42501';
end $$;
revoke all on function public.monitor_team_allow(uuid, text[]) from public, anon, authenticated;

-- Records: viewers change none. An approval needs an owner, or a manager within their limit.
create or replace function public.monitor_team_records() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_site uuid; v_kind text; v_eur numeric; v_limit numeric;
begin
  if tg_op = 'DELETE' then v_site := old.site_id; v_kind := old.kind; else v_site := new.site_id; v_kind := new.kind; end if;
  perform public.monitor_team_allow(v_site, array['owner', 'manager', 'technician']);
  if tg_op <> 'DELETE' and v_kind = 'approval' and auth.uid() is not null then
    perform public.monitor_team_allow(v_site, array['owner', 'manager']);
    if public.monitor_role(v_site) = 'manager' and coalesce(new.body ->> 'answer', '') not in ('no', 'changes') then
      if jsonb_typeof(new.body -> 'eur') not in ('number', 'null') then raise exception 'the amount must be a number' using errcode = '22023'; end if;
      v_eur := abs(coalesce((new.body ->> 'eur')::numeric, 0));
      select coalesce(m.approve_limit, 0) into v_limit from public.monitor_site_members m where m.site_id = v_site and m.user_id = auth.uid();
      if v_eur > v_limit then raise exception 'this is over your limit of % euro: an owner can approve it', v_limit using errcode = '42501'; end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.monitor_team_records() from public, anon, authenticated;
drop trigger if exists monitor_team_records on public.monitor_records;
-- "update of body": deleting an account clears user_id on its records, which must never be refused.
create trigger monitor_team_records before insert or delete or update of body on public.monitor_records
  for each row execute function public.monitor_team_records();

-- Settings and test messages, comments and the log, and private links: not for viewers. API keys: owners and managers.
create or replace function public.monitor_team_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_site uuid;
begin
  if tg_op = 'DELETE' then v_row := to_jsonb(old); else v_row := to_jsonb(new); end if;
  if tg_table_name = 'monitor_sites' then v_site := (v_row ->> 'id')::uuid;
  elsif tg_table_name = 'monitor_shares' then select r.site_id into v_site from public.monitor_reports r where r.id = (v_row ->> 'report_id')::bigint;
  else v_site := (v_row ->> 'site_id')::uuid;
  end if;
  if v_site is not null then
    perform public.monitor_team_allow(v_site, case when tg_table_name = 'monitor_api_keys' then array['owner', 'manager'] else array['owner', 'manager', 'technician'] end);
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.monitor_team_change() from public, anon, authenticated;
drop trigger if exists monitor_team_settings on public.monitor_sites;
create trigger monitor_team_settings before update of settings, hooks_tested_at on public.monitor_sites
  for each row execute function public.monitor_team_change();
drop trigger if exists monitor_team_activity on public.monitor_activity;
create trigger monitor_team_activity before insert on public.monitor_activity for each row execute function public.monitor_team_change();
drop trigger if exists monitor_team_shares on public.monitor_shares;
create trigger monitor_team_shares before insert or delete on public.monitor_shares for each row execute function public.monitor_team_change();
drop trigger if exists monitor_team_job_shares on public.monitor_job_shares;
create trigger monitor_team_job_shares before insert or delete on public.monitor_job_shares for each row execute function public.monitor_team_change();
drop trigger if exists monitor_team_api_keys on public.monitor_api_keys;
create trigger monitor_team_api_keys before insert or update of revoked_at on public.monitor_api_keys for each row execute function public.monitor_team_change();

-- ---- Who is on the site ---------------------------------------------------------------------------------------------
-- For any member: everyone on the site, by the part of their email before the @.
create or replace function public.monitor_list_members(p_site uuid)
returns table (user_id uuid, name text, role text, approve_limit numeric, added_at bigint, you boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  return query select m.user_id, coalesce(nullif(left(split_part(u.email, '@', 1), 40), ''), 'Someone'), m.role, m.approve_limit,
      extract(epoch from m.added_at)::bigint, m.user_id = auth.uid()
    from public.monitor_site_members m join auth.users u on u.id = m.user_id where m.site_id = p_site order by m.added_at, m.user_id;
end $$;
revoke all on function public.monitor_list_members(uuid) from public, anon;
grant execute on function public.monitor_list_members(uuid) to authenticated;

-- Refuses anyone but an owner. Locks the site so two owners can't remove each other at the same moment.
create or replace function public.monitor_owner_gate(p_site uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  perform 1 from public.monitor_sites s where s.id = p_site for update;
  if public.monitor_role(p_site) is distinct from 'owner' then raise exception 'only an owner can do that' using errcode = '42501'; end if;
end $$;
revoke all on function public.monitor_owner_gate(uuid) from public, anon, authenticated;

create or replace function public.monitor_keeps_owner(p_site uuid, p_user uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.monitor_site_members m where m.site_id = p_site and m.user_id = p_user and m.role = 'owner')
     and not exists (select 1 from public.monitor_site_members m where m.site_id = p_site and m.user_id <> p_user and m.role = 'owner') then
    raise exception 'a site needs at least one owner: make someone else an owner first' using errcode = '22023';
  end if;
end $$;
revoke all on function public.monitor_keeps_owner(uuid, uuid) from public, anon, authenticated;

create or replace function public.monitor_set_role(p_site uuid, p_user uuid, p_role text, p_limit numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_owner_gate(p_site);
  if p_role is null or p_role not in ('owner', 'manager', 'technician', 'viewer') then raise exception 'no such role' using errcode = '22023'; end if;
  if p_role = 'manager' and p_limit is null then raise exception 'say up to what amount a manager may approve' using errcode = '22023'; end if;
  if p_role <> 'owner' then perform public.monitor_keeps_owner(p_site, p_user); end if;
  update public.monitor_site_members m set role = p_role, approve_limit = case when p_role = 'manager' then p_limit end
    where m.site_id = p_site and m.user_id = p_user;
  if not found then raise exception 'they are not on this site' using errcode = '22023'; end if;
end $$;
revoke all on function public.monitor_set_role(uuid, uuid, text, numeric) from public, anon;
grant execute on function public.monitor_set_role(uuid, uuid, text, numeric) to authenticated;

-- An owner removes someone; anyone may remove themselves. The last owner stays.
create or replace function public.monitor_remove_member(p_site uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is distinct from auth.uid() then perform public.monitor_owner_gate(p_site);
  else
    if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
    perform 1 from public.monitor_sites s where s.id = p_site for update;
  end if;
  perform public.monitor_keeps_owner(p_site, p_user);
  delete from public.monitor_site_members m where m.site_id = p_site and m.user_id = p_user;
end $$;
revoke all on function public.monitor_remove_member(uuid, uuid) from public, anon;
grant execute on function public.monitor_remove_member(uuid, uuid) to authenticated;

-- ---- Invites --------------------------------------------------------------------------------------------------------
-- An owner makes a code and passes it on. It is shown once, works once, and runs out; only its hash is kept.
create or replace function public.monitor_create_invite(p_site uuid, p_role text, p_limit numeric default null, p_days int default 7) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_raw text := upper(left(replace(gen_random_uuid()::text, '-', ''), 20)); v_until timestamptz; v_id bigint;
begin
  perform public.monitor_owner_gate(p_site);
  if p_role is null or p_role not in ('owner', 'manager', 'technician', 'viewer') then raise exception 'no such role' using errcode = '22023'; end if;
  if p_role = 'manager' and p_limit is null then raise exception 'say up to what amount a manager may approve' using errcode = '22023'; end if;
  if p_days is null or p_days not between 1 and 14 then raise exception 'a code lasts 1 to 14 days' using errcode = '22023'; end if;
  if (select count(*) from public.monitor_invites i where i.site_id = p_site and i.used_at is null and i.expires_at > now()) >= 20 then
    raise exception 'there are 20 codes waiting: cancel one first' using errcode = '54000';
  end if;
  v_until := now() + make_interval(days => p_days);
  insert into public.monitor_invites (site_id, code_sha256, role, approve_limit, created_by, expires_at)
  values (p_site, encode(sha256(convert_to(v_raw, 'UTF8')), 'hex'), p_role, case when p_role = 'manager' then p_limit end, auth.uid(), v_until)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'code', regexp_replace(v_raw, '(.{5})(?=.)', '\1-', 'g'), 'expires_at', extract(epoch from v_until)::bigint);
end $$;
revoke all on function public.monitor_create_invite(uuid, text, numeric, int) from public, anon;
grant execute on function public.monitor_create_invite(uuid, text, numeric, int) to authenticated;

create or replace function public.monitor_list_invites(p_site uuid)
returns table (id bigint, role text, approve_limit numeric, created_at bigint, expires_at bigint)
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_owner_gate(p_site);
  return query select i.id, i.role, i.approve_limit, extract(epoch from i.created_at)::bigint, extract(epoch from i.expires_at)::bigint
    from public.monitor_invites i where i.site_id = p_site and i.used_at is null and i.expires_at > now() order by i.id;
end $$;
revoke all on function public.monitor_list_invites(uuid) from public, anon;
grant execute on function public.monitor_list_invites(uuid) to authenticated;

create or replace function public.monitor_cancel_invite(p_site uuid, p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_owner_gate(p_site);
  delete from public.monitor_invites i where i.site_id = p_site and i.id = p_id and i.used_at is null;
end $$;
revoke all on function public.monitor_cancel_invite(uuid, bigint) from public, anon;
grant execute on function public.monitor_cancel_invite(uuid, bigint) to authenticated;

-- A signed-in user joins with a code. Marking it used and joining are one step, so two people can't both use it, and a
-- code whose maker is no longer an owner of the site does nothing.
create or replace function public.monitor_redeem_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.monitor_invites; v_name text;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  update public.monitor_invites i set used_at = now(), used_by = auth.uid()
   where i.code_sha256 = encode(sha256(convert_to(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex')
     and i.used_at is null and i.expires_at > now()
     and (exists (select 1 from public.monitor_site_members m where m.site_id = i.site_id and m.user_id = i.created_by and m.role = 'owner')
          or exists (select 1 from public.profiles p where p.id = i.created_by and p.is_staff))
  returning * into v;
  if v.id is null then raise exception 'that code is not valid: it may be used or out of date' using errcode = '22023'; end if;
  -- Refusing here undoes the update above, so the code stays unused.
  if exists (select 1 from public.monitor_site_members m where m.site_id = v.site_id and m.user_id = auth.uid()) then
    raise exception 'you are already on this site' using errcode = '22023';
  end if;
  insert into public.monitor_site_members (site_id, user_id, role, approve_limit) values (v.site_id, auth.uid(), v.role, v.approve_limit);
  select s.name into v_name from public.monitor_sites s where s.id = v.site_id;
  return jsonb_build_object('site', v.site_id, 'name', v_name, 'role', v.role);
end $$;
revoke all on function public.monitor_redeem_invite(text) from public, anon;
grant execute on function public.monitor_redeem_invite(text) to authenticated;

-- ---- The site's data, the owner's to take or delete -----------------------------------------------------------------
-- Everything kept about a site except the uploads (below), and never a token, a key or a hash.
create or replace function public.monitor_export_site(p_site uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_owner_gate(p_site);
  return jsonb_build_object(
    'exported_at', now(),
    'site', (select to_jsonb(s) - 'token_sha256' from public.monitor_sites s where s.id = p_site),
    'members', coalesce((select jsonb_agg(to_jsonb(m) - 'user_id' - 'you') from public.monitor_list_members(p_site) m), '[]'),
    'records', coalesce((select jsonb_agg(to_jsonb(r) - 'site_id' - 'user_id' order by r.kind, r.id) from public.monitor_records r where r.site_id = p_site), '[]'),
    'record_log', coalesce((select jsonb_agg(to_jsonb(l) - 'site_id' - 'user_id' order by l.n) from public.monitor_record_log l where l.site_id = p_site), '[]'),
    'activity', coalesce((select jsonb_agg(to_jsonb(a) - 'site_id' - 'user_id' order by a.id) from public.monitor_activity a where a.site_id = p_site), '[]'),
    'reports', coalesce((select jsonb_agg(to_jsonb(r) - 'site_id' order by r.id) from public.monitor_reports r where r.site_id = p_site), '[]'),
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('subject', a.subject, 'sent_at', a.sent_at) order by a.id) from public.monitor_alerts a where a.site_id = p_site), '[]'),
    'api_keys', coalesce((select jsonb_agg(jsonb_build_object('name', k.name, 'scope', k.scope, 'created_at', k.created_at, 'revoked_at', k.revoked_at) order by k.id) from public.monitor_api_keys k where k.site_id = p_site), '[]'),
    'uploads', (select count(*) from public.monitor_uploads u where u.site_id = p_site));
end $$;
revoke all on function public.monitor_export_site(uuid) from public, anon;
grant execute on function public.monitor_export_site(uuid) to authenticated;

-- The uploads, a page at a time: ask again with the last id until nothing comes back.
create or replace function public.monitor_export_uploads(p_site uuid, p_after bigint default 0, p_limit int default 500)
returns table (id bigint, kind text, name text, body jsonb, received_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_owner_gate(p_site);
  return query select u.id, u.kind, u.name, u.body, u.received_at from public.monitor_uploads u
    where u.site_id = p_site and u.id > coalesce(p_after, 0) order by u.id limit least(greatest(coalesce(p_limit, 500), 1), 1000);
end $$;
revoke all on function public.monitor_export_uploads(uuid, bigint, int) from public, anon;
grant execute on function public.monitor_export_uploads(uuid, bigint, int) to authenticated;

-- Deletes the site and everything kept about it, at once and for good. The owner types the site's name to mean it.
create or replace function public.monitor_delete_site(p_site uuid, p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_owner_gate(p_site);
  if p_confirm is distinct from (select s.name from public.monitor_sites s where s.id = p_site) then
    raise exception 'type the site''s name exactly to delete it' using errcode = '22023';
  end if;
  delete from public.monitor_sites s where s.id = p_site;
end $$;
revoke all on function public.monitor_delete_site(uuid, text) from public, anon;
grant execute on function public.monitor_delete_site(uuid, text) to authenticated;
