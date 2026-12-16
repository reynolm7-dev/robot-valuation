-- Read-only ERP/MES source connections and imported-record staging.
-- Run after factory-workspaces.sql. Safe to re-run.
-- Credentials are stored in Supabase Vault; only opaque secret IDs appear in public rows.
-- The Edge Function is the only writer of sync runs and source records.

create table if not exists public.factory_source_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.factory_workspaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  provider text not null check (provider = 'odata_v4'),
  source_system text not null check (char_length(btrim(source_system)) between 2 and 80),
  base_url text not null check (base_url ~ '^https://[^/@?#]+(/[^?#]*)?$'),
  resource_path text not null check (
    char_length(btrim(resource_path)) between 1 and 240
    and left(resource_path, 1) <> '/'
    and position('..' in resource_path) = 0
    and position('?' in resource_path) = 0
    and position('#' in resource_path) = 0
  ),
  entity_type text not null check (entity_type in ('production_order','execution','material','wip')),
  external_id_field text not null check (char_length(btrim(external_id_field)) between 1 and 160),
  updated_at_field text,
  field_map jsonb not null check (jsonb_typeof(field_map) = 'object' and octet_length(field_map::text) <= 8000),
  page_size integer not null default 100 check (page_size between 1 and 1000),
  read_only boolean not null default true check (read_only),
  secret_id uuid not null unique,
  status text not null default 'configured' check (status in ('configured','active','paused','error')),
  sync_cursor jsonb not null default '{}'::jsonb check (jsonb_typeof(sync_cursor) = 'object'),
  last_sync_at timestamptz,
  last_sync_status text check (last_sync_status is null or last_sync_status in ('succeeded','partial','failed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name),
  unique (id, workspace_id)
);

create table if not exists public.factory_source_sync_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.factory_workspaces(id) on delete cascade,
  connection_id uuid not null,
  status text not null check (status in ('running','succeeded','partial','failed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  pages_read integer not null default 0 check (pages_read >= 0),
  records_seen integer not null default 0 check (records_seen >= 0),
  records_inserted integer not null default 0 check (records_inserted >= 0),
  records_updated integer not null default 0 check (records_updated >= 0),
  records_unchanged integer not null default 0 check (records_unchanged >= 0),
  records_unmatched integer not null default 0 check (records_unmatched >= 0),
  records_conflict integer not null default 0 check (records_conflict >= 0),
  records_invalid integer not null default 0 check (records_invalid >= 0),
  checkpoint_before jsonb not null default '{}'::jsonb check (jsonb_typeof(checkpoint_before) = 'object'),
  checkpoint_after jsonb not null default '{}'::jsonb check (jsonb_typeof(checkpoint_after) = 'object'),
  error_summary text check (error_summary is null or char_length(error_summary) <= 500),
  triggered_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, workspace_id, connection_id),
  foreign key (connection_id, workspace_id) references public.factory_source_connections(id, workspace_id) on delete cascade
);

create table if not exists public.factory_source_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.factory_workspaces(id) on delete cascade,
  connection_id uuid not null,
  sync_run_id uuid,
  entity_type text not null check (entity_type in ('production_order','execution','material','wip')),
  external_id text not null check (char_length(btrim(external_id)) between 1 and 240),
  source_updated_at timestamptz,
  source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 65536),
  normalized jsonb check (normalized is null or jsonb_typeof(normalized) = 'object'),
  canonical_id text,
  mapping_status text not null check (mapping_status in ('matched','unmatched','conflict','invalid')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (connection_id, entity_type, external_id),
  foreign key (connection_id, workspace_id) references public.factory_source_connections(id, workspace_id) on delete cascade,
  foreign key (sync_run_id, workspace_id, connection_id) references public.factory_source_sync_runs(id, workspace_id, connection_id) on delete set null (sync_run_id)
);

create index if not exists factory_source_connections_workspace_idx
  on public.factory_source_connections(workspace_id, created_at desc);
create index if not exists factory_source_sync_runs_connection_idx
  on public.factory_source_sync_runs(connection_id, started_at desc);
create unique index if not exists factory_source_sync_runs_one_active_idx
  on public.factory_source_sync_runs(connection_id) where status = 'running';
create index if not exists factory_source_records_workspace_status_idx
  on public.factory_source_records(workspace_id, mapping_status, entity_type);
create index if not exists factory_source_records_connection_updated_idx
  on public.factory_source_records(connection_id, source_updated_at desc);

alter table public.factory_source_connections enable row level security;
alter table public.factory_source_sync_runs enable row level security;
alter table public.factory_source_records enable row level security;

revoke all on public.factory_source_connections, public.factory_source_sync_runs, public.factory_source_records from anon, authenticated;
grant select on public.factory_source_connections, public.factory_source_sync_runs, public.factory_source_records to authenticated;
grant all on public.factory_source_connections, public.factory_source_sync_runs, public.factory_source_records to service_role;

drop policy if exists "factory source connections: members read" on public.factory_source_connections;
create policy "factory source connections: members read" on public.factory_source_connections
  for select to authenticated using (public.is_factory_workspace_member(workspace_id));

drop policy if exists "factory source sync runs: members read" on public.factory_source_sync_runs;
create policy "factory source sync runs: members read" on public.factory_source_sync_runs
  for select to authenticated using (public.is_factory_workspace_member(workspace_id));

drop policy if exists "factory source records: members read" on public.factory_source_records;
create policy "factory source records: members read" on public.factory_source_records
  for select to authenticated using (public.is_factory_workspace_member(workspace_id));

-- Remove Vault secrets even when a workspace is deleted and its connections cascade.
create schema if not exists private;
create or replace function private.cleanup_factory_source_connection_secret()
returns trigger language plpgsql security definer set search_path = '' as $cleanup$
begin
  delete from vault.secrets where id = old.secret_id;
  return old;
end $cleanup$;
revoke all on function private.cleanup_factory_source_connection_secret() from public, anon, authenticated;
drop trigger if exists factory_source_connection_cleanup_secret on public.factory_source_connections;
create trigger factory_source_connection_cleanup_secret
  after delete on public.factory_source_connections
  for each row execute function private.cleanup_factory_source_connection_secret();

-- Credentials enter through this authenticated RPC, are written directly to Vault, and are never returned.
create or replace function public.factory_source_connection_create(
  p_workspace uuid, p_name text, p_source_system text, p_base_url text, p_resource_path text,
  p_entity_type text, p_external_id_field text, p_updated_at_field text, p_field_map jsonb,
  p_page_size integer, p_access_token text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := gen_random_uuid();
  v_secret uuid;
  v_name text := btrim(coalesce(p_name, ''));
  v_source text := btrim(coalesce(p_source_system, ''));
  v_url text := btrim(coalesce(p_base_url, ''));
  v_path text := btrim(coalesce(p_resource_path, ''));
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if coalesce(public.factory_workspace_role(p_workspace), '') not in ('owner','editor') then
    raise exception 'workspace editor access required' using errcode = '42501';
  end if;
  if char_length(v_name) not between 2 and 120 or char_length(v_source) not between 2 and 80 then
    raise exception 'connection name or source-system name is invalid' using errcode = '22023';
  end if;
  if v_url !~ '^https://[^/@?#]+(/[^?#]*)?$' or v_path = '' or left(v_path,1) = '/'
    or position('..' in v_path) > 0 or position('?' in v_path) > 0 or position('#' in v_path) > 0 then
    raise exception 'only a relative HTTPS OData resource path is supported' using errcode = '22023';
  end if;
  if p_entity_type not in ('production_order','execution','material','wip')
    or char_length(btrim(coalesce(p_external_id_field,''))) = 0
    or jsonb_typeof(p_field_map) is distinct from 'object'
    or octet_length(p_field_map::text) > 8000
    or p_page_size not between 1 and 1000 then
    raise exception 'connector field mapping or paging configuration is invalid' using errcode = '22023';
  end if;
  if char_length(coalesce(p_access_token,'')) not between 1 and 16000 then
    raise exception 'access token is required and must be at most 16,000 characters' using errcode = '22023';
  end if;

  v_secret := vault.create_secret(p_access_token, 'halberd-source-' || v_id::text, 'Read-only ERP/MES connector credential');
  insert into public.factory_source_connections(
    id, workspace_id, name, provider, source_system, base_url, resource_path, entity_type,
    external_id_field, updated_at_field, field_map, page_size, secret_id, created_by
  ) values (
    v_id, p_workspace, v_name, 'odata_v4', v_source, v_url, v_path, p_entity_type,
    btrim(p_external_id_field), nullif(btrim(coalesce(p_updated_at_field,'')), ''),
    p_field_map, coalesce(p_page_size,100), v_secret, v_uid
  );
  return v_id;
end $$;

create or replace function public.factory_source_connection_rotate_secret(p_connection uuid, p_access_token text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_secret uuid;
  v_workspace uuid;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select secret_id, workspace_id into v_secret, v_workspace
    from public.factory_source_connections where id = p_connection for update;
  if not found then raise exception 'connection not found' using errcode = 'P0002'; end if;
  if coalesce(public.factory_workspace_role(v_workspace), '') not in ('owner','editor') then
    raise exception 'workspace editor access required' using errcode = '42501';
  end if;
  if char_length(coalesce(p_access_token,'')) not between 1 and 16000 then
    raise exception 'access token is required and must be at most 16,000 characters' using errcode = '22023';
  end if;
  perform vault.update_secret(v_secret, p_access_token);
  update public.factory_source_connections set status='configured', updated_at=now() where id=p_connection;
end $$;

create or replace function public.factory_source_connection_delete(p_connection uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_workspace uuid;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select workspace_id into v_workspace
    from public.factory_source_connections where id = p_connection for update;
  if not found then return; end if;
  if public.factory_workspace_role(v_workspace) is distinct from 'owner' then
    raise exception 'workspace owner access required' using errcode = '42501';
  end if;
  delete from public.factory_source_connections where id=p_connection;
end $$;

-- Exposed only to the Edge Function's service role. This is SECURITY INVOKER so Vault's own
-- service_role grants apply; no authenticated client can execute it or read decrypted secrets.
create or replace function public.factory_source_secret(p_connection uuid)
returns text language plpgsql stable set search_path = '' as $$
declare
  v_role text := current_setting('request.jwt.claim.role', true);
  v_secret uuid;
begin
  if v_role is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  select secret_id into v_secret from public.factory_source_connections where id=p_connection;
  if v_secret is null then raise exception 'connection not found' using errcode = 'P0002'; end if;
  return (select decrypted_secret from vault.decrypted_secrets where id=v_secret);
end $$;

revoke all on function public.factory_source_connection_create(uuid,text,text,text,text,text,text,text,jsonb,integer,text) from public, anon;
grant execute on function public.factory_source_connection_create(uuid,text,text,text,text,text,text,text,jsonb,integer,text) to authenticated;
revoke all on function public.factory_source_connection_rotate_secret(uuid,text) from public, anon;
grant execute on function public.factory_source_connection_rotate_secret(uuid,text) to authenticated;
revoke all on function public.factory_source_connection_delete(uuid) from public, anon;
grant execute on function public.factory_source_connection_delete(uuid) to authenticated;
revoke all on function public.factory_source_secret(uuid) from public, anon, authenticated;
grant execute on function public.factory_source_secret(uuid) to service_role;
