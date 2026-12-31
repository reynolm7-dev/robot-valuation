-- Roles, invites, spending limits, and a site's data exported or deleted by its owner. NOT run on the live database:
-- until it is, every member of a site can do everything.
--
-- NOT READY: DO NOT RUN. A technician, or a manager with a spending limit, can still get past the role check with a
-- request made by hand, because answers, approvals and tasks are saved inside the settings as one text:
--   1. moving the date in the kept copy ("snap") of an old "not a problem" makes it close a new problem;
--   2. moving "closedAt" on an old task makes its approval cover a new problem;
--   3. entries left out of a save are not compared, so a whole list can be emptied, and a page opened before a manager's
--      answer erases it; a save it does refuse doesn't say to reload the page.
-- First give answers, approvals and tasks records of their own, with one function per action that checks the role.
--
-- RUN supabase/records.sql FIRST. Without it this file stops and changes nothing. Safe to re-run.
--
--   owner       everything, including who is on the site, roles, invites, export and deletion
--   manager     works the site and approves, up to a spending limit if the owner set one; makes API keys
--   technician  works the site: records, settings, comments; says whether a finding is real; takes a repair on
--   viewer      reads only
--
-- Who gets what when the file runs: the member who made the site becomes its owner and every other member a manager with
-- no spending limit, so everyone can work as they do today. Where no member made the site, the longest-standing one is
-- the owner. The first person added to a site is its owner, later ones managers. Halberd staff count as owners. A site
-- with members is never left without an owner: the only one cannot leave or be demoted, and if they delete their account
-- the member with the highest role, then the longest-standing, becomes owner, and the activity log says so.
--
-- The checks are triggers, so they hold whichever function writes. They act on a signed-in user: the SQL editor and the
-- API (which has no user) are left as they were, and a key stops working when its maker may no longer make one. A key
-- made before this file ran, by someone whose account has since been deleted, has no maker and still works. Run this
-- before or after to see those, and revoke any you don't know:
--   select s.name as site, k.id, k.name, k.scope, k.created_at from public.monitor_api_keys k
--     join public.monitor_sites s on s.id = k.site_id where k.created_by is null and k.revoked_at is null order by 1, 2;
--
-- Approvals. Saying a finding is real, or partly, is not one, and nor is a repair task you give yourself. Saying a problem
-- is not one, leaving it, and approving a repair for someone else (or for nobody named) need an owner or a manager. A
-- manager with a limit gives the cost: a number "eur" on the task in the settings, or on a record of kind 'approval'.
-- A technician and a manager with a limit have the findings and work lists compared entry by entry, and only what is
-- allowed goes through (monitor_team_lists).
--
-- NOT HIDDEN: the chat and work order webhook addresses are part of the site's settings, which every member reads whole,
-- viewers too (the column grant in sites.sql). Hiding them from technicians and viewers means keeping them somewhere
-- else and changing what reads them (alerts.sql, the API and the app), which this file does not do. Only the export
-- leaves them out.

begin;

do $$ begin
  if to_regclass('public.monitor_records') is null then
    raise exception 'run supabase/records.sql first, then this file';
  end if;
  if to_regclass('public.monitor_drawings') is null then
    raise exception 'run supabase/drawings.sql first, then this file';
  end if;
  if to_regclass('public.monitor_plans') is null then
    raise exception 'run supabase/plan.sql first, then this file';
  end if;
  if to_regclass('public.monitor_quotes') is null then
    raise exception 'run supabase/quotes.sql first, then this file';
  end if;
  if to_regclass('public.monitor_machines') is null then
    raise exception 'run supabase/register.sql first, then this file';
  end if;
end $$;

alter table public.monitor_site_members add column if not exists role text;
alter table public.monitor_site_members add column if not exists approve_limit numeric;   -- euro, managers only; null: no limit
alter table public.monitor_site_members drop constraint if exists monitor_site_members_role_ok;
alter table public.monitor_site_members add constraint monitor_site_members_role_ok
  check (role in ('owner', 'manager', 'technician', 'viewer') and (approve_limit is null or approve_limit >= 0));

-- Members with no role yet, on the first run only.
update public.monitor_site_members m set role = 'owner' from public.monitor_sites s
 where s.id = m.site_id and s.created_by = m.user_id and m.role is null;
update public.monitor_site_members m set role = 'owner'
 where (m.site_id, m.user_id) in (select distinct on (x.site_id) x.site_id, x.user_id from public.monitor_site_members x
     where not exists (select 1 from public.monitor_site_members o where o.site_id = x.site_id and o.role = 'owner')
     order by x.site_id, x.added_at, x.user_id);
update public.monitor_site_members set role = 'manager' where role is null;
alter table public.monitor_site_members alter column role set not null;

-- Someone added without a role (staff in the SQL editor, or a new site's maker).
create or replace function public.monitor_team_new_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.role is null then
    new.role := case when exists (select 1 from public.monitor_site_members m where m.site_id = new.site_id and m.role = 'owner') then 'manager' else 'owner' end;
  end if;
  return new;
end $$;
revoke all on function public.monitor_team_new_member() from public, anon, authenticated;
drop trigger if exists monitor_team_new_member on public.monitor_site_members;
create trigger monitor_team_new_member before insert on public.monitor_site_members for each row execute function public.monitor_team_new_member();

-- An entry about the team in the activity log. It does not go through the log's 30 a minute or the role check, so a full
-- log never stops a role change, a removal, an invite or an export, and each is recorded.
create or replace function public.monitor_team_log(p_site uuid, p_what text, p_who text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('halberd.team_log', 'on', true);
  insert into public.monitor_activity (site_id, user_id, who, what)
  values (p_site, case when p_who is null then auth.uid() end, coalesce(p_who, public.monitor_member_name()), left(p_what, 500));
  perform set_config('halberd.team_log', '', true);
end $$;
revoke all on function public.monitor_team_log(uuid, text, text) from public, anon, authenticated;

-- The only owner cannot leave or be demoted, by a function or in the SQL editor. Deleting an account is never refused: the
-- member with the highest role, then the longest-standing, takes over. The site's row is locked so two owners can't leave
-- at the same moment. A site being deleted takes its members with it.
create or replace function public.monitor_team_keeps_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_next uuid; v_who text; v_gone boolean;
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    select s.name into v_name from public.monitor_sites s where s.id = old.site_id for no key update;
    -- An account deleted in the same statement no longer counts, though its membership may not have gone yet.
    if found and not exists (select 1 from public.monitor_site_members m join auth.users u on u.id = m.user_id
        where m.site_id = old.site_id and m.user_id <> old.user_id and m.role = 'owner') then
      v_gone := not exists (select 1 from auth.users u where u.id = old.user_id);
      if not v_gone then
        raise exception 'the only owner of % cannot leave or be demoted: make someone else an owner first, or delete the site', v_name using errcode = '22023';
      end if;
      -- Locked, so someone deleting their account at the same moment is waited for and passed over, not half taken.
      select m.user_id, coalesce(nullif(left(split_part(u.email, '@', 1), 40), ''), 'Someone') into v_next, v_who
        from public.monitor_site_members m join auth.users u on u.id = m.user_id
        where m.site_id = old.site_id and m.user_id <> old.user_id
        order by array_position(array['manager', 'technician', 'viewer'], m.role), m.added_at, m.user_id limit 1 for update of m;
      if v_next is not null then
        update public.monitor_site_members m set role = 'owner', approve_limit = null where m.site_id = old.site_id and m.user_id = v_next;
        perform public.monitor_team_log(old.site_id, 'The only owner deleted their account: ' || v_who || ' is now the owner', 'Halberd');
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.monitor_team_keeps_owner() from public, anon, authenticated;
drop trigger if exists monitor_team_keeps_owner on public.monitor_site_members;
create trigger monitor_team_keeps_owner before delete or update of role on public.monitor_site_members
  for each row execute function public.monitor_team_keeps_owner();

-- A member who may no longer make keys (owner, manager) or links (anyone but a viewer) has theirs ended.
create or replace function public.monitor_team_ends_access() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_role text;
begin
  if tg_op = 'UPDATE' then v_role := new.role; end if;
  if not exists (select 1 from public.monitor_sites s where s.id = old.site_id)
     or exists (select 1 from public.profiles p where p.id = old.user_id and p.is_staff) then return null; end if;
  if v_role is null or v_role not in ('owner', 'manager') then
    update public.monitor_api_keys k set revoked_at = now() where k.site_id = old.site_id and k.created_by = old.user_id and k.revoked_at is null;
  end if;
  if v_role is null or v_role = 'viewer' then
    update public.monitor_shares x set expires_at = now() from public.monitor_reports r
     where x.report_id = r.id and r.site_id = old.site_id and x.created_by = old.user_id and x.expires_at > now();
    update public.monitor_job_shares x set expires_at = now(), cached = null
     where x.site_id = old.site_id and x.created_by = old.user_id and x.expires_at > now();
  end if;
  return null;
end $$;
revoke all on function public.monitor_team_ends_access() from public, anon, authenticated;
drop trigger if exists monitor_team_ends_access on public.monitor_site_members;
create trigger monitor_team_ends_access after delete or update of role on public.monitor_site_members
  for each row execute function public.monitor_team_ends_access();

-- A deleted account: its keys and links end too (the database then forgets who made them).
create or replace function public.monitor_team_maker_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'monitor_api_keys' then new.revoked_at := coalesce(new.revoked_at, now());
  else new.expires_at := least(new.expires_at, now());
  end if;
  return new;
end $$;
revoke all on function public.monitor_team_maker_gone() from public, anon, authenticated;
drop trigger if exists monitor_team_maker_gone on public.monitor_api_keys;
create trigger monitor_team_maker_gone before update of created_by on public.monitor_api_keys
  for each row when (new.created_by is null) execute function public.monitor_team_maker_gone();
drop trigger if exists monitor_team_maker_gone on public.monitor_shares;
create trigger monitor_team_maker_gone before update of created_by on public.monitor_shares
  for each row when (new.created_by is null) execute function public.monitor_team_maker_gone();
drop trigger if exists monitor_team_maker_gone on public.monitor_job_shares;
create trigger monitor_team_maker_gone before update of created_by on public.monitor_job_shares
  for each row when (new.created_by is null) execute function public.monitor_team_maker_gone();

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
      select m.approve_limit into v_limit from public.monitor_site_members m where m.site_id = v_site and m.user_id = auth.uid();
      if v_limit is not null then
        -- An amount that isn't known is not nought.
        if jsonb_typeof(new.body -> 'eur') is distinct from 'number' then
          raise exception 'give the cost: an approval with no amount cannot be checked against your limit of % euro. An owner can approve it without one', v_limit using errcode = '22023';
        end if;
        v_eur := abs((new.body ->> 'eur')::numeric);
        if v_eur > v_limit then raise exception 'this is over your limit of % euro: an owner can approve it', v_limit using errcode = '42501'; end if;
      end if;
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

-- The register of machines: viewers change none of it. Every change to a link or a place changes its machine's row too.
create or replace function public.monitor_team_machines() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_team_allow(new.site_id, array['owner', 'manager', 'technician']);
  return new;
end $$;
revoke all on function public.monitor_team_machines() from public, anon, authenticated;
drop trigger if exists monitor_team_machines on public.monitor_machines;
create trigger monitor_team_machines before insert or update on public.monitor_machines for each row execute function public.monitor_team_machines();

-- Stock promised to an order, and a report at a step: anyone but a viewer. Releasing a plan: an owner or a manager; its own promises go with it. An order
-- changed by the API or in the SQL editor (no user) still frees its stock.
create or replace function public.monitor_team_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_team_allow(new.site_id, case when tg_table_name = 'monitor_plans' then array['owner', 'manager'] else array['owner', 'manager', 'technician'] end);
  return new;
end $$;
revoke all on function public.monitor_team_plan() from public, anon, authenticated;
drop trigger if exists monitor_team_plan on public.monitor_plans;
create trigger monitor_team_plan before insert on public.monitor_plans for each row execute function public.monitor_team_plan();
drop trigger if exists monitor_team_plan on public.monitor_reservations;
create trigger monitor_team_plan before insert or update of state on public.monitor_reservations for each row execute function public.monitor_team_plan();
drop trigger if exists monitor_team_plan on public.monitor_step_reports;
create trigger monitor_team_plan before insert on public.monitor_step_reports for each row execute function public.monitor_team_plan();

-- Who may not approve (a technician, and a manager with a limit) has the findings and work lists in the settings compared
-- entry by entry, before and after, and only what is listed here goes through. Anything else new or changed is refused,
-- whatever its shape, so nothing has to be named to be stopped.
drop function if exists public.monitor_team_yeses(jsonb);
drop function if exists public.monitor_team_closings(jsonb);
drop function if exists public.monitor_team_repairs(jsonb, text);

create or replace function public.monitor_team_list(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$ select case when jsonb_typeof(p) = 'array' then p else '[]' end $$;
revoke all on function public.monitor_team_list(jsonb) from public, anon, authenticated;

-- The keys whose value differs between two entries.
create or replace function public.monitor_team_changed(o jsonb, n jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(k), '{}') from (select jsonb_object_keys(coalesce(o, '{}')) union select jsonb_object_keys(n)) x(k)
   where o -> k is distinct from n -> k
$$;
revoke all on function public.monitor_team_changed(jsonb, jsonb) from public, anon, authenticated;

-- A finding closed by a person: answered not a problem, or left, in any shape the app would take as left.
create or replace function public.monitor_team_closed(x jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(x ->> 'answer' = 'wrong', false) or coalesce(x -> 'left', 'null') not in ('null'::jsonb, 'false'::jsonb)
$$;
revoke all on function public.monitor_team_closed(jsonb) from public, anon, authenticated;

-- A to-do, not a repair: no problem on a robot or machine behind it, and not one of George's.
create or replace function public.monitor_team_todo(x jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select x ->> 'source' is distinct from 'halberd' and (coalesce(jsonb_typeof(x -> 'issue'), 'null') = 'null'
    or jsonb_typeof(x -> 'issue') = 'string' and x ->> 'issue' ~ '^(order|line|rule):|:service$')
$$;
revoke all on function public.monitor_team_todo(jsonb) from public, anon, authenticated;

-- p_role: 'technician', or 'manager' with p_limit set. p_me: the name their work is saved under.
create or replace function public.monitor_team_lists(p_old jsonb, p_new jsonb, p_role text, p_limit numeric, p_me text) returns void
language plpgsql immutable set search_path = '' as $$
declare
  v_list text; o jsonb; n jsonb; ch text[]; a jsonb; v_old jsonb; v_new jsonb;
  v_me text := lower(p_me); v_mine boolean; v_ok boolean;
  c_closing constant text := 'only an owner or a manager can say a problem is not one, or leave it as it is';
begin
  foreach v_list in array array['findings', 'work'] loop
    v_old := public.monitor_team_list(p_old -> v_list);
    v_new := public.monitor_team_list(p_new -> v_list);
    if p_new -> v_list is distinct from p_old -> v_list and coalesce(jsonb_typeof(p_new -> v_list), 'array') <> 'array' then
      raise exception 'the % list must be a list', v_list using errcode = '22023';
    end if;
    if exists (select 1 from (select x.v ->> 'id' as id, count(*) as c from jsonb_array_elements(v_new) x(v) where x.v ->> 'id' is not null group by 1) d
        where d.c > 1 and d.c > (select count(*) from jsonb_array_elements(v_old) y(v) where y.v ->> 'id' = d.id)) then
      raise exception 'two entries in the % list have one id', v_list using errcode = '22023';
    end if;
    for n in select x.v from jsonb_array_elements(v_new) x(v) where not exists (select 1 from jsonb_array_elements(v_old) y(v) where y.v = x.v) loop
      if jsonb_typeof(n) <> 'object' or n ->> 'id' is null then raise exception 'every entry in the % list needs an id', v_list using errcode = '22023'; end if;
      o := null;
      select y.v into o from jsonb_array_elements(v_old) y(v) where y.v ->> 'id' = n ->> 'id' limit 1;
      ch := public.monitor_team_changed(o, n);

      if v_list = 'findings' then
        -- The kept copy of an approval (it outlives the readings) must be the one already there, or match a task.
        a := n -> 'snap' -> 'approved';
        if coalesce(jsonb_typeof(a), 'null') <> 'null' and a is distinct from o -> 'snap' -> 'approved' and not exists (
            select 1 from jsonb_array_elements(public.monitor_team_list(p_old -> 'work') || public.monitor_team_list(p_new -> 'work')) t(v)
             where coalesce(t.v ->> 'by', '') = coalesce(a ->> 'by', '') and coalesce(t.v ->> 'owner', '') = coalesce(a ->> 'owner', '') and t.v -> 'at' is not distinct from a -> 'at') then
          raise exception 'a repair is recorded as approved only by approving it' using errcode = '42501';
        end if;
        continue when p_role <> 'technician';   -- a manager may close a problem, limit or not
        if o is not null and ch && array['robot', 'check', 'from'] then
          raise exception 'only an owner or a manager can change which problem an answer is about' using errcode = '42501';
        end if;
        if public.monitor_team_closed(n) then
          -- Closed before and left as it was: only the kept copy and the figures beside it may move.
          if o is null or not ch <@ array['snap', 'worth', 'credit', 'same'] then raise exception '%', c_closing using errcode = '42501'; end if;
        elsif coalesce(n ->> 'answer', 'right') not in ('right', 'partly') then
          raise exception 'a finding is answered right or partly: %', c_closing using errcode = '42501';
        elsif ch && array['answer', 'cause', 'by', 'at'] and n ->> 'answer' is not null and lower(btrim(coalesce(n ->> 'by', p_me))) <> v_me then
          raise exception 'an answer is saved under your own name (%)', p_me using errcode = '42501';
        end if;
        if exists (select 1 from unnest(array['worth', 'credit']) k where k = any(ch) and coalesce(jsonb_typeof(n -> k), 'null') <> 'null'
            and lower(btrim(coalesce(n -> k ->> 'by', p_me))) <> v_me) then
          raise exception 'a figure is saved under your own name (%)', p_me using errcode = '42501';
        end if;
        if n -> 'snap' ->> 'state' in ('wrong', 'left') and n -> 'snap' ->> 'state' is distinct from o -> 'snap' ->> 'state'
           and not public.monitor_team_closed(n) and not public.monitor_team_closed(coalesce(o, '{}')) then
          raise exception '%', c_closing using errcode = '42501';
        end if;

      else
        v_mine := lower(btrim(coalesce(n ->> 'owner', ''))) = v_me;
        -- A name they add or change must be their own.
        if ('by' = any(ch) and lower(btrim(coalesce(n ->> 'by', p_me))) <> v_me)
           or ('closedBy' = any(ch) and lower(btrim(coalesce(n ->> 'closedBy', p_me))) <> v_me) then
          raise exception 'a task is saved under your own name (%)', p_me using errcode = '42501';
        end if;
        v_ok := case
          -- New: a to-do, a dismissed suggestion, or a repair they take on themselves.
          when o is null then public.monitor_team_todo(n) or coalesce(n ->> 'state' = 'dismissed', false) or (v_mine and coalesce(n ->> 'state' in ('open', 'done'), false))
          when public.monitor_team_todo(o) and public.monitor_team_todo(n) then true
          -- There before: marking it done or undoing that; and, when it ends up theirs, claiming it or moving its date.
          else coalesce(o ->> 'state' in ('open', 'done') and n ->> 'state' in ('open', 'done'), false)
            and (ch <@ array['state', 'closedBy', 'closedAt'] or v_mine and ch <@ array['state', 'closedBy', 'closedAt', 'owner', 'due'])
        end;
        if v_ok then continue; end if;
        if p_role = 'technician' then
          if v_mine then raise exception 'only an owner or a manager can change that on a task' using errcode = '42501'; end if;
          raise exception 'approving a repair for someone else needs an owner or a manager. To take it on yourself, give yourself (%) as its owner on its finding''s page', p_me using errcode = '42501';
        end if;
        -- A manager with a limit. An amount that isn't known is not nought.
        if jsonb_typeof(n -> 'eur') is distinct from 'number' then
          raise exception 'give the cost of this repair on its finding''s page, under Approve the repair: without it, it cannot be checked against your limit of % euro. An owner can approve it without one', p_limit using errcode = '22023';
        elsif abs((n ->> 'eur')::numeric) > p_limit then
          raise exception 'this is over your limit of % euro: an owner can approve it', p_limit using errcode = '42501';
        end if;
      end if;
    end loop;
  end loop;
end $$;
revoke all on function public.monitor_team_lists(jsonb, jsonb, text, numeric, text) from public, anon, authenticated;

-- Settings and test messages, comments and the log, and private links: not for viewers. API keys: owners and managers.
-- A change made by another trigger (a member's keys and links ending) is not theirs to be checked.
create or replace function public.monitor_team_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_site uuid; v_role text; v_limit numeric;
begin
  if tg_op = 'DELETE' then v_row := to_jsonb(old); else v_row := to_jsonb(new); end if;
  if pg_trigger_depth() = 1 and not (tg_table_name = 'monitor_activity' and coalesce(current_setting('halberd.team_log', true), '') = 'on') then
    if tg_table_name = 'monitor_sites' then v_site := (v_row ->> 'id')::uuid;
    elsif tg_table_name = 'monitor_shares' then select r.site_id into v_site from public.monitor_reports r where r.id = (v_row ->> 'report_id')::bigint;
    else v_site := (v_row ->> 'site_id')::uuid;
    end if;
    if v_site is not null then
      perform public.monitor_team_allow(v_site, case when tg_table_name = 'monitor_api_keys' then array['owner', 'manager'] else array['owner', 'manager', 'technician'] end);
    end if;
    if tg_table_name = 'monitor_sites' and auth.uid() is not null then
      v_role := public.monitor_role(v_site);
      if v_role = 'manager' then
        select m.approve_limit into v_limit from public.monitor_site_members m where m.site_id = v_site and m.user_id = auth.uid();
      end if;
      if v_role = 'technician' or v_limit is not null then
        perform public.monitor_team_lists(to_jsonb(old) -> 'settings', to_jsonb(new) -> 'settings', v_role, v_limit, public.monitor_member_name());
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.monitor_team_change() from public, anon, authenticated;
drop trigger if exists monitor_team_settings on public.monitor_sites;
create trigger monitor_team_settings before update of settings, hooks_tested_at on public.monitor_sites
  for each row execute function public.monitor_team_change();
drop trigger if exists monitor_team_activity on public.monitor_activity;
create trigger monitor_team_activity before insert or delete on public.monitor_activity for each row execute function public.monitor_team_change();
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
  perform 1 from public.monitor_sites s where s.id = p_site for no key update;   -- uploads carry on
  if public.monitor_role(p_site) is distinct from 'owner' then raise exception 'only an owner can do that' using errcode = '42501'; end if;
end $$;
revoke all on function public.monitor_owner_gate(uuid) from public, anon, authenticated;

-- p_limit: what a manager may approve up to, in euro. Null means no limit, and is how an owner gives or restores that.
create or replace function public.monitor_set_role(p_site uuid, p_user uuid, p_role text, p_limit numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_owner_gate(p_site);
  if p_role is null or p_role not in ('owner', 'manager', 'technician', 'viewer') then raise exception 'no such role' using errcode = '22023'; end if;
  update public.monitor_site_members m set role = p_role, approve_limit = case when p_role = 'manager' then p_limit end
    where m.site_id = p_site and m.user_id = p_user;
  if not found then raise exception 'they are not on this site' using errcode = '22023'; end if;
  perform public.monitor_team_log(p_site, 'Changed a member''s role to ' || p_role);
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
  end if;
  delete from public.monitor_site_members m where m.site_id = p_site and m.user_id = p_user;
  if found then perform public.monitor_team_log(p_site, case when p_user = auth.uid() then 'Left the site' else 'Removed a member' end); end if;
end $$;
revoke all on function public.monitor_remove_member(uuid, uuid) from public, anon;
grant execute on function public.monitor_remove_member(uuid, uuid) to authenticated;

-- ---- Invites --------------------------------------------------------------------------------------------------------
-- An owner makes a code and passes it on. It is shown once, works once, and runs out; only its hash is kept. A manager's
-- code with no p_limit makes a manager with no limit.
create or replace function public.monitor_create_invite(p_site uuid, p_role text, p_limit numeric default null, p_days int default 7) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_raw text := upper(left(replace(gen_random_uuid()::text, '-', ''), 20)); v_until timestamptz; v_id bigint;
begin
  perform public.monitor_owner_gate(p_site);
  if p_role is null or p_role not in ('owner', 'manager', 'technician', 'viewer') then raise exception 'no such role' using errcode = '22023'; end if;
  if p_days is null or p_days not between 1 and 14 then raise exception 'a code lasts 1 to 14 days' using errcode = '22023'; end if;
  if (select count(*) from public.monitor_invites i where i.site_id = p_site and i.used_at is null and i.expires_at > now()) >= 20 then
    raise exception 'there are 20 codes waiting: cancel one first' using errcode = '54000';
  end if;
  v_until := now() + make_interval(days => p_days);
  insert into public.monitor_invites (site_id, code_sha256, role, approve_limit, created_by, expires_at)
  values (p_site, encode(sha256(convert_to(v_raw, 'UTF8')), 'hex'), p_role, case when p_role = 'manager' then p_limit end, auth.uid(), v_until)
  returning id into v_id;
  perform public.monitor_team_log(p_site, 'Made an invite code for a ' || p_role);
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
-- What the site holds, apart from the uploads (below): the site and its settings, members, records and their log, the
-- activity log, weekly reports, emails sent, files refused, and API keys by name. Left out on purpose,
-- because they open something: tokens, keys, hashes, invite codes, share links and the chat and work order webhook addresses.
create or replace function public.monitor_export_site(p_site uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_owner_gate(p_site);
  perform public.monitor_team_log(p_site, 'Exported the site''s data');
  return jsonb_build_object(
    'exported_at', now(),
    'site', (select (to_jsonb(s) - 'token_sha256') #- '{settings,hooks}' from public.monitor_sites s where s.id = p_site),
    'members', coalesce((select jsonb_agg(to_jsonb(m) - 'user_id' - 'you') from public.monitor_list_members(p_site) m), '[]'),
    'records', coalesce((select jsonb_agg(to_jsonb(r) - 'site_id' - 'user_id' order by r.kind, r.id) from public.monitor_records r where r.site_id = p_site), '[]'),
    'record_log', coalesce((select jsonb_agg(to_jsonb(l) - 'site_id' - 'user_id' order by l.n) from public.monitor_record_log l where l.site_id = p_site), '[]'),
    'quotes', coalesce((select jsonb_agg(to_jsonb(q) - 'site_id' || jsonb_build_object(
      'versions', (select jsonb_agg(to_jsonb(x) - 'site_id' - 'quote' - 'user_id' order by x.version) from public.monitor_quote_versions x where x.site_id = q.site_id and x.quote = q.id),
      'events', (select jsonb_agg(to_jsonb(v) - 'site_id' - 'quote' - 'user_id' order by v.n) from public.monitor_quote_events v where v.site_id = q.site_id and v.quote = q.id)) order by q.number) from public.monitor_quotes q where q.site_id = p_site), '[]'),
    'drawings', public.monitor_list_drawings(p_site),
    'plans', coalesce((select jsonb_agg(to_jsonb(p) - 'site_id' - 'user_id' order by p.version) from public.monitor_plans p where p.site_id = p_site), '[]'),
    'reservations', coalesce((select jsonb_agg(to_jsonb(v) - 'site_id' - 'user_id' order by v.at, v.id) from public.monitor_reservations v where v.site_id = p_site), '[]'),
    'step_reports', coalesce((select jsonb_agg(to_jsonb(r) - 'site_id' - 'user_id' order by r.job, r.step, r.n) from public.monitor_step_reports r where r.site_id = p_site), '[]'),
    'machines', public.monitor_list_machines(p_site),
    'machine_log', coalesce((select jsonb_agg(to_jsonb(l) - 'site_id' - 'user_id' order by l.n) from public.monitor_machine_log l where l.site_id = p_site), '[]'),
    'activity', coalesce((select jsonb_agg(to_jsonb(a) - 'site_id' - 'user_id' order by a.id) from public.monitor_activity a where a.site_id = p_site), '[]'),
    'reports', coalesce((select jsonb_agg(to_jsonb(r) - 'site_id' order by r.id) from public.monitor_reports r where r.site_id = p_site), '[]'),
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('subject', a.subject, 'sent_at', a.sent_at) order by a.id) from public.monitor_alerts a where a.site_id = p_site), '[]'),
    'api_keys', coalesce((select jsonb_agg(jsonb_build_object('name', k.name, 'scope', k.scope, 'created_at', k.created_at, 'revoked_at', k.revoked_at) order by k.id) from public.monitor_api_keys k where k.site_id = p_site), '[]'),
    'refused', coalesce((select jsonb_agg(to_jsonb(f) - 'site_id' order by f.id) from public.monitor_refused f where f.site_id = p_site), '[]'),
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

-- What deleting the site would take with it, for the owner to read first.
create or replace function public.monitor_delete_preview(p_site uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_owner_gate(p_site);
  return jsonb_build_object(
    'people', (select count(*) from public.monitor_site_members x where x.site_id = p_site),
    'uploads', (select count(*) from public.monitor_uploads x where x.site_id = p_site),
    'records', (select count(*) from public.monitor_records x where x.site_id = p_site),
    'quotes', (select count(*) from public.monitor_quotes x where x.site_id = p_site),
    'drawings', (select count(*) from public.monitor_drawings x where x.site_id = p_site),
    'plans', (select count(*) from public.monitor_plans x where x.site_id = p_site),
    'reservations', (select count(*) from public.monitor_reservations x where x.site_id = p_site),
    'step_reports', (select count(*) from public.monitor_step_reports x where x.site_id = p_site),
    'machines', (select count(*) from public.monitor_machines x where x.site_id = p_site),
    'reports', (select count(*) from public.monitor_reports x where x.site_id = p_site),
    'activity', (select count(*) from public.monitor_activity x where x.site_id = p_site),
    'api_keys', (select count(*) from public.monitor_api_keys x where x.site_id = p_site and x.revoked_at is null),
    'alerts', (select count(*) from public.monitor_alerts x where x.site_id = p_site),
    'share_links', (select count(*) from public.monitor_shares x join public.monitor_reports r on r.id = x.report_id where r.site_id = p_site)
      + (select count(*) from public.monitor_job_shares x where x.site_id = p_site),
    'invites', (select count(*) from public.monitor_invites x where x.site_id = p_site),
    'record_history', (select count(*) from public.monitor_record_log x where x.site_id = p_site));
end $$;
revoke all on function public.monitor_delete_preview(uuid) from public, anon;
grant execute on function public.monitor_delete_preview(uuid) to authenticated;

-- Deletes the site and everything kept about it, at once and for good. The owner types the site's name to mean it, and
-- passes back the counts they were shown: if anything has been added or taken since, nothing is deleted.
drop function if exists public.monitor_delete_site(uuid, text);
create or replace function public.monitor_delete_site(p_site uuid, p_confirm text, p_seen jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_owner_gate(p_site);
  if p_confirm is distinct from (select s.name from public.monitor_sites s where s.id = p_site) then
    raise exception 'type the site''s name exactly to delete it' using errcode = '22023';
  end if;
  perform 1 from public.monitor_sites s where s.id = p_site for update;   -- nothing new arrives between the count and the delete
  if p_seen is distinct from public.monitor_delete_preview(p_site) then
    raise exception 'the site has changed since you were shown what it holds: look again before deleting it' using errcode = '22023';
  end if;
  delete from public.monitor_sites s where s.id = p_site;
end $$;
revoke all on function public.monitor_delete_site(uuid, text, jsonb) from public, anon;
grant execute on function public.monitor_delete_site(uuid, text, jsonb) to authenticated;

commit;
