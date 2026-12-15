-- First-class planned factory workspaces, deliberately separate from monitor_sites.
-- Run after schema.sql. Safe to re-run.
--
-- A factory workspace exists before equipment is purchased or connected. It is owned by a
-- signed-in account, has explicit collaborators, and keeps immutable profile revisions.
-- Browser clients never write these tables directly: SECURITY DEFINER RPCs enforce ownership,
-- role, profile identity, optimistic concurrency and revision history.

create table if not exists public.factory_workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  created_by uuid not null references auth.users(id) on delete cascade,
  profile jsonb not null,
  profile_version integer not null default 1 check (profile_version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint factory_workspaces_profile_object check (
    jsonb_typeof(profile) = 'object'
    and octet_length(profile::text) <= 65536
    and profile ->> 'schemaVersion' = '1'
    and coalesce(profile ->> 'status', '') in ('planned', 'in_progress', 'connected')
  )
);

create table if not exists public.factory_workspace_members (
  workspace_id uuid not null references public.factory_workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.factory_workspace_revisions (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.factory_workspaces(id) on delete cascade,
  version integer not null check (version >= 1),
  profile jsonb not null check (jsonb_typeof(profile) = 'object' and octet_length(profile::text) <= 65536),
  saved_by uuid references auth.users(id) on delete set null,
  saved_at timestamptz not null default now(),
  unique (workspace_id, version)
);

create index if not exists factory_workspace_members_user_idx
  on public.factory_workspace_members(user_id, workspace_id);
create index if not exists factory_workspace_revisions_workspace_idx
  on public.factory_workspace_revisions(workspace_id, version desc);

create or replace function public.is_factory_workspace_member(p_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.factory_workspace_members m
    where m.workspace_id = p_workspace and m.user_id = auth.uid()
  );
$$;

create or replace function public.factory_workspace_role(p_workspace uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.role from public.factory_workspace_members m
  where m.workspace_id = p_workspace and m.user_id = auth.uid()
  limit 1;
$$;

alter table public.factory_workspaces enable row level security;
alter table public.factory_workspace_members enable row level security;
alter table public.factory_workspace_revisions enable row level security;

revoke all on public.factory_workspaces, public.factory_workspace_members, public.factory_workspace_revisions
  from anon, authenticated;
grant select on public.factory_workspaces, public.factory_workspace_members, public.factory_workspace_revisions
  to authenticated;

drop policy if exists "factory workspaces: members read" on public.factory_workspaces;
create policy "factory workspaces: members read" on public.factory_workspaces
  for select to authenticated using (public.is_factory_workspace_member(id));

drop policy if exists "factory workspace members: members read" on public.factory_workspace_members;
create policy "factory workspace members: members read" on public.factory_workspace_members
  for select to authenticated using (public.is_factory_workspace_member(workspace_id));

drop policy if exists "factory workspace revisions: members read" on public.factory_workspace_revisions;
create policy "factory workspace revisions: members read" on public.factory_workspace_revisions
  for select to authenticated using (public.is_factory_workspace_member(workspace_id));

-- Creates a workspace and its first profile atomically. The owner membership is created before
-- the transaction commits; no unowned workspace can be observed.
create or replace function public.factory_workspace_create(p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := gen_random_uuid();
  v_name text := btrim(coalesce(p_name, ''));
  v_now timestamptz := now();
  v_profile jsonb;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if char_length(v_name) not between 2 and 120 then
    raise exception 'Factory name must be between 2 and 120 characters' using errcode = '22023';
  end if;
  if (select count(*) from public.factory_workspace_members m
      where m.user_id = v_uid and m.role = 'owner') >= 10 then
    raise exception 'Workspace limit reached' using errcode = '54000';
  end if;

  v_profile := jsonb_build_object(
    'schemaVersion', 1, 'id', v_id::text, 'name', v_name, 'status', 'planned',
    'industry', null, 'manufacturingStage', null, 'targetLaunchDate', null,
    'product', null, 'demand', null, 'operatingCalendar', null, 'budget', null,
    'site', jsonb_build_object('status', 'not_selected', 'location', null, 'constraints', '[]'::jsonb),
    'processSteps', '[]'::jsonb, 'assumptions', '[]'::jsonb,
    'version', 1, 'history', '[]'::jsonb,
    'createdAt', v_now, 'createdBy', v_uid,
    'updatedAt', v_now, 'updatedBy', v_uid
  );

  insert into public.factory_workspaces(id, name, created_by, profile, profile_version)
  values (v_id, v_name, v_uid, v_profile, 1);
  insert into public.factory_workspace_members(workspace_id, user_id, role)
  values (v_id, v_uid, 'owner');
  insert into public.factory_workspace_revisions(workspace_id, version, profile, saved_by)
  values (v_id, 1, v_profile, v_uid);

  return jsonb_build_object('id', v_id, 'profile', v_profile, 'version', 1);
end $$;

-- The owner may add an existing Halberd account as an editor or viewer.
create or replace function public.factory_workspace_add_member(
  p_workspace uuid, p_user uuid, p_role text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if public.factory_workspace_role(p_workspace) is distinct from 'owner' then
    raise exception 'workspace owner access required' using errcode = '42501';
  end if;
  if coalesce(p_role, '') not in ('editor', 'viewer') then
    raise exception 'member role must be editor or viewer' using errcode = '22023';
  end if;
  if p_user is null or p_user = auth.uid() or not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'Halberd account not found' using errcode = '22023';
  end if;
  insert into public.factory_workspace_members(workspace_id, user_id, role)
    values (p_workspace, p_user, p_role)
    on conflict (workspace_id, user_id) do update set role = excluded.role;
end $$;

-- Saves a complete profile snapshot. The expected version prevents silent overwrites when two
-- collaborators edit concurrently. The previous profile is retained as an immutable revision.
create or replace function public.factory_workspace_save_profile(
  p_workspace uuid, p_profile jsonb, p_expected_version integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_current public.factory_workspaces%rowtype;
  v_next jsonb;
  v_now timestamptz := now();
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if coalesce(public.factory_workspace_role(p_workspace), '') not in ('owner', 'editor') then
    raise exception 'workspace editor access required' using errcode = '42501';
  end if;
  if p_profile is null or jsonb_typeof(p_profile) is distinct from 'object' then
    raise exception 'profile must be a JSON object' using errcode = '22023';
  end if;
  if octet_length(p_profile::text) > 65536 then raise exception 'profile too large' using errcode = '54000'; end if;
  if p_profile ->> 'schemaVersion' is distinct from '1' then
    raise exception 'unsupported profile schema version' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_profile) as field(key)
    where field.key not in (
      'schemaVersion', 'id', 'name', 'status', 'industry', 'manufacturingStage',
      'targetLaunchDate', 'product', 'demand', 'operatingCalendar', 'budget',
      'site', 'processSteps', 'assumptions', 'version', 'history',
      'createdAt', 'createdBy', 'updatedAt', 'updatedBy'
    )
  ) then raise exception 'profile contains unsupported fields' using errcode = '22023'; end if;
  if p_profile ->> 'id' is distinct from p_workspace::text then
    raise exception 'profile identity cannot be changed' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_profile ->> 'name', ''))) not between 2 and 120 then
    raise exception 'factory name must be between 2 and 120 characters' using errcode = '22023';
  end if;
  if coalesce(p_profile ->> 'status', '') not in ('planned', 'in_progress', 'connected') then
    raise exception 'unsupported factory status' using errcode = '22023';
  end if;

  select * into v_current from public.factory_workspaces where id = p_workspace for update;
  if not found then raise exception 'workspace not found' using errcode = 'P0002'; end if;
  if p_expected_version is distinct from v_current.profile_version then
    raise exception 'profile version conflict; reload before saving' using errcode = '40001';
  end if;

  v_next := p_profile
    || jsonb_build_object(
      'version', v_current.profile_version + 1,
      'history', coalesce(v_current.profile -> 'history', '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object(
          'version', v_current.profile_version,
          'savedAt', v_current.profile -> 'updatedAt',
          'savedBy', v_current.profile -> 'updatedBy',
          'snapshot', v_current.profile - 'history'
        )),
      'createdAt', v_current.profile -> 'createdAt',
      'createdBy', v_current.profile -> 'createdBy',
      'updatedAt', v_now,
      'updatedBy', v_uid
    );

  insert into public.factory_workspace_revisions(workspace_id, version, profile, saved_by)
    values (p_workspace, v_current.profile_version + 1, v_next, v_uid);

  update public.factory_workspaces
    set name = v_next ->> 'name', profile = v_next,
        profile_version = v_current.profile_version + 1, updated_at = v_now
    where id = p_workspace;

  return v_next;
end $$;

revoke all on function public.is_factory_workspace_member(uuid) from public;
revoke all on function public.factory_workspace_role(uuid) from public;
revoke all on function public.factory_workspace_create(text) from public, anon;
revoke all on function public.factory_workspace_add_member(uuid, uuid, text) from public, anon;
revoke all on function public.factory_workspace_save_profile(uuid, jsonb, integer) from public, anon;
grant execute on function public.is_factory_workspace_member(uuid) to authenticated;
grant execute on function public.factory_workspace_role(uuid) to authenticated;
grant execute on function public.factory_workspace_create(text) to authenticated;
grant execute on function public.factory_workspace_add_member(uuid, uuid, text) to authenticated;
grant execute on function public.factory_workspace_save_profile(uuid, jsonb, integer) to authenticated;
