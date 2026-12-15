-- Read-only equipment event ingestion and verified production actuals.
-- Run after factory-workspaces.sql and factory-integrations.sql. Safe to re-run.

grant usage on schema extensions to service_role, authenticated;
grant execute on function extensions.digest(bytea,text) to service_role, authenticated;

create table if not exists public.factory_event_devices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.factory_workspaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  source_system text not null check (char_length(btrim(source_system)) between 2 and 80),
  asset_canonical_id text not null check (char_length(btrim(asset_canonical_id)) between 1 and 180),
  token_hash text unique,
  token_prefix text,
  status text not null default 'active' check (status in ('active','paused','revoked')),
  last_sequence bigint check (last_sequence is null or last_sequence >= 1),
  last_seen_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id)
);

create table if not exists public.factory_equipment_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.factory_workspaces(id) on delete cascade,
  device_id uuid not null,
  source_event_id text not null check (char_length(btrim(source_event_id)) between 1 and 160),
  source_sequence bigint not null check (source_sequence >= 1),
  source_system text not null,
  asset_canonical_id text not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  event_type text not null check (event_type in ('cycle_completed','production_counter','machine_state','alarm','quality_result')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 65536),
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  normalized jsonb check (normalized is null or jsonb_typeof(normalized) = 'object'),
  processing_status text not null default 'pending_sequence'
    check (processing_status in ('accepted','pending_sequence','out_of_order','conflict')),
  verification_status text not null default 'pending'
    check (verification_status in ('pending','pending_clock','pending_mapping','pending_unit','conflict','verified','informational','rejected')),
  error_reason text check (error_reason is null or char_length(error_reason) <= 500),
  created_at timestamptz not null default now(),
  unique (device_id, source_event_id),
  unique (device_id, source_sequence),
  unique (id, workspace_id, device_id),
  foreign key (device_id, workspace_id)
    references public.factory_event_devices(id, workspace_id) on delete cascade
);

create table if not exists public.factory_production_actuals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.factory_workspaces(id) on delete cascade,
  device_id uuid not null,
  equipment_event_id uuid not null unique,
  source_event_id text not null,
  source_sequence bigint not null check (source_sequence >= 1),
  source_system text not null,
  asset_canonical_id text not null,
  order_canonical_id text not null,
  work_centre_canonical_id text not null,
  operation_canonical_id text not null,
  good_quantity numeric(18,6) not null check (good_quantity >= 0),
  scrap_quantity numeric(18,6) not null check (scrap_quantity >= 0),
  unit text not null check (char_length(btrim(unit)) between 1 and 40),
  occurred_at timestamptz not null,
  verified_at timestamptz not null,
  verification_basis jsonb not null default '{}'::jsonb check (jsonb_typeof(verification_basis) = 'object'),
  created_at timestamptz not null default now(),
  unique (device_id, source_event_id),
  foreign key (device_id, workspace_id)
    references public.factory_event_devices(id, workspace_id) on delete cascade,
  foreign key (equipment_event_id, workspace_id, device_id)
    references public.factory_equipment_events(id, workspace_id, device_id) on delete cascade
);

create table if not exists public.factory_equipment_counters (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.factory_workspaces(id) on delete cascade,
  device_id uuid not null,
  counter_name text not null,
  counter_epoch text not null,
  last_value numeric(18,6) not null check (last_value >= 0),
  unit text not null,
  last_sequence bigint not null check (last_sequence >= 1),
  updated_at timestamptz not null default now(),
  unique (device_id, counter_name),
  foreign key (device_id, workspace_id)
    references public.factory_event_devices(id, workspace_id) on delete cascade
);

create index if not exists factory_event_devices_workspace_idx
  on public.factory_event_devices(workspace_id, created_at desc);
create index if not exists factory_equipment_events_workspace_time_idx
  on public.factory_equipment_events(workspace_id, occurred_at desc);
create index if not exists factory_equipment_events_pending_idx
  on public.factory_equipment_events(device_id, processing_status, verification_status, source_sequence);
create index if not exists factory_production_actuals_workspace_time_idx
  on public.factory_production_actuals(workspace_id, occurred_at desc);

alter table public.factory_event_devices enable row level security;
alter table public.factory_equipment_events enable row level security;
alter table public.factory_production_actuals enable row level security;
alter table public.factory_equipment_counters enable row level security;

revoke all on public.factory_event_devices, public.factory_equipment_events,
  public.factory_production_actuals, public.factory_equipment_counters from anon, authenticated;
grant select on public.factory_event_devices, public.factory_equipment_events,
  public.factory_production_actuals to authenticated;
grant all on public.factory_event_devices, public.factory_equipment_events,
  public.factory_equipment_counters to service_role;
grant select, insert on public.factory_production_actuals to service_role;

drop policy if exists "factory event devices: members read" on public.factory_event_devices;
create policy "factory event devices: members read" on public.factory_event_devices
  for select to authenticated using (public.is_factory_workspace_member(workspace_id));
drop policy if exists "factory equipment events: members read" on public.factory_equipment_events;
create policy "factory equipment events: members read" on public.factory_equipment_events
  for select to authenticated using (public.is_factory_workspace_member(workspace_id));
drop policy if exists "factory production actuals: members read" on public.factory_production_actuals;
create policy "factory production actuals: members read" on public.factory_production_actuals
  for select to authenticated using (public.is_factory_workspace_member(workspace_id));

-- Generate a one-time device bearer token. Only its SHA-256 digest is persisted.
create or replace function public.factory_event_device_create(p_workspace uuid, p_name text, p_source_system text, p_asset_canonical_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := gen_random_uuid();
  v_token text := gen_random_uuid()::text || gen_random_uuid()::text;
  v_asset text := btrim(coalesce(p_asset_canonical_id,''));
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if coalesce(public.factory_workspace_role(p_workspace),'') not in ('owner','editor') then
    raise exception 'workspace editor access required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.factory_workspaces w,
      jsonb_array_elements(coalesce(w.profile #> '{site,masterData,entities}','[]'::jsonb)) as entities(entity)
    where w.id=p_workspace and entity->>'entityType'='asset' and entity->>'canonicalId'=v_asset
  ) then raise exception 'asset canonical ID is not registered in this workspace' using errcode = '22023'; end if;
  insert into public.factory_event_devices(id,workspace_id,name,source_system,asset_canonical_id,token_hash,token_prefix,created_by)
  values(v_id,p_workspace,btrim(p_name),btrim(p_source_system),v_asset,
    encode(extensions.digest(convert_to(v_token,'UTF8'),'sha256'),'hex'),left(v_token,12),v_uid);
  return jsonb_build_object('device_id',v_id,'token',v_token,'token_prefix',left(v_token,12));
end $$;

create or replace function public.factory_event_device_rotate_token(p_device uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_workspace uuid;
  v_token text := gen_random_uuid()::text || gen_random_uuid()::text;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select workspace_id into v_workspace from public.factory_event_devices where id=p_device for update;
  if not found then raise exception 'device not found' using errcode = 'P0002'; end if;
  if coalesce(public.factory_workspace_role(v_workspace),'') not in ('owner','editor') then
    raise exception 'workspace editor access required' using errcode = '42501';
  end if;
  update public.factory_event_devices set token_hash=encode(extensions.digest(convert_to(v_token,'UTF8'),'sha256'),'hex'),
    token_prefix=left(v_token,12),status='active',updated_at=now() where id=p_device;
  return jsonb_build_object('device_id',p_device,'token',v_token,'token_prefix',left(v_token,12));
end $$;

create or replace function public.factory_event_device_revoke(p_device uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_workspace uuid;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select workspace_id into v_workspace from public.factory_event_devices where id=p_device for update;
  if not found then return; end if;
  if coalesce(public.factory_workspace_role(v_workspace),'') not in ('owner','editor') then
    raise exception 'workspace editor access required' using errcode = '42501';
  end if;
  update public.factory_event_devices set status='revoked',token_hash=null,updated_at=now() where id=p_device;
end $$;

-- Device ingestion is a service-role-only transaction: deduplicate event IDs, detect sequence
-- conflicts, and advance only a contiguous sequence window. A first observed event establishes baseline.
create or replace function public.factory_equipment_ingest_batch(p_device uuid, p_events jsonb, p_received_at timestamptz default now())
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_device public.factory_event_devices%rowtype;
  v_event jsonb;
  v_event_id text;
  v_sequence bigint;
  v_inserted uuid;
  v_inserted_count integer := 0;
  v_duplicate_count integer := 0;
  v_conflict_count integer := 0;
  v_invalid_count integer := 0;
  v_last bigint;
  v_next bigint;
begin
  if current_setting('request.jwt.claim.role',true) is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_events) is distinct from 'array' then
    raise exception 'event batch must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) > 1000 then
    raise exception 'event batch cannot exceed 1,000 items' using errcode = '22023';
  end if;
  select * into v_device from public.factory_event_devices where id=p_device and status='active' for update;
  if not found then raise exception 'active device not found' using errcode = 'P0002'; end if;
  v_last := v_device.last_sequence;

  for v_event in
    select value from jsonb_array_elements(p_events)
    order by case when value->>'sequence' ~ '^[0-9]{1,18}$' then (value->>'sequence')::bigint else 9223372036854775807 end
  loop
    v_event_id := btrim(coalesce(v_event->>'eventId',''));
    if v_event_id = '' or char_length(v_event_id) > 160
      or coalesce(v_event->>'sequence','') !~ '^[1-9][0-9]{0,17}$'
      or coalesce(v_event->>'occurredAt','') = ''
      or coalesce(v_event->>'eventType','') not in ('cycle_completed','production_counter','machine_state','alarm','quality_result') then
      v_invalid_count := v_invalid_count + 1;
      continue;
    end if;
    v_sequence := (v_event->>'sequence')::bigint;
    begin
      insert into public.factory_equipment_events(
        workspace_id,device_id,source_event_id,source_sequence,source_system,asset_canonical_id,
        occurred_at,received_at,event_type,payload,payload_hash,normalized,processing_status,verification_status
      ) values (
        v_device.workspace_id,p_device,v_event_id,v_sequence,v_device.source_system,v_device.asset_canonical_id,
        (v_event->>'occurredAt')::timestamptz,p_received_at,v_event->>'eventType',v_event,
        encode(extensions.digest(convert_to(v_event::text,'UTF8'),'sha256'),'hex'),v_event,'pending_sequence','pending'
      ) on conflict (device_id,source_event_id) do nothing returning id into v_inserted;
      if v_inserted is null then v_duplicate_count := v_duplicate_count + 1;
      else v_inserted_count := v_inserted_count + 1;
      end if;
    exception when unique_violation then
      v_conflict_count := v_conflict_count + 1;
    when others then
      v_invalid_count := v_invalid_count + 1;
    end;
  end loop;

  if v_last is null then
    select source_sequence into v_last from public.factory_equipment_events
      where device_id=p_device and processing_status='pending_sequence'
      order by source_sequence limit 1 for update;
    if v_last is not null then
      update public.factory_equipment_events set processing_status='accepted'
        where device_id=p_device and source_sequence=v_last and processing_status='pending_sequence';
    end if;
  end if;
  if v_last is not null then
    loop
      select source_sequence into v_next from public.factory_equipment_events
        where device_id=p_device and processing_status='pending_sequence' and source_sequence=v_last+1
        limit 1 for update;
      exit when not found;
      update public.factory_equipment_events set processing_status='accepted'
        where device_id=p_device and source_sequence=v_next and processing_status='pending_sequence';
      v_last := v_next;
    end loop;
    update public.factory_equipment_events set processing_status='out_of_order'
      where device_id=p_device and processing_status='pending_sequence' and source_sequence <= v_last;
  end if;

  update public.factory_event_devices set last_sequence=v_last,last_seen_at=p_received_at,updated_at=now() where id=p_device;
  return jsonb_build_object('inserted',v_inserted_count,'duplicates',v_duplicate_count,
    'sequence_conflicts',v_conflict_count,'invalid',v_invalid_count,'last_sequence',v_last);
end $$;

-- The only function allowed to create verified production actuals.
create or replace function public.factory_equipment_commit_event(
  p_event uuid, p_verification_status text, p_normalized jsonb default null,
  p_error_reason text default null, p_actual jsonb default null
) returns jsonb language plpgsql set search_path = '' as $$
declare
  v_event public.factory_equipment_events%rowtype;
  v_good numeric;
  v_scrap numeric;
begin
  if current_setting('request.jwt.claim.role',true) is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_verification_status not in ('pending','pending_clock','pending_mapping','pending_unit','conflict','verified','informational','rejected') then
    raise exception 'invalid verification status' using errcode = '22023';
  end if;
  select * into v_event from public.factory_equipment_events where id=p_event for update;
  if not found then raise exception 'equipment event not found' using errcode = 'P0002'; end if;
  if v_event.verification_status='verified' then
    return jsonb_build_object('status','verified','idempotent',true);
  end if;
  if p_verification_status='verified' then
    if v_event.processing_status <> 'accepted' or v_event.event_type <> 'cycle_completed'
      or jsonb_typeof(p_actual) is distinct from 'object' then
      raise exception 'only accepted cycle-completed events can create verified actuals' using errcode = '22023';
    end if;
    v_good := (p_actual->>'goodQuantity')::numeric;
    v_scrap := (p_actual->>'scrapQuantity')::numeric;
    if v_good < 0 or v_scrap < 0 or v_good + v_scrap <= 0
      or p_actual->>'assetCanonicalId' is distinct from v_event.asset_canonical_id
      or coalesce(p_actual->>'orderCanonicalId','') = ''
      or coalesce(p_actual->>'workCentreCanonicalId','') = ''
      or coalesce(p_actual->>'operationCanonicalId','') = ''
      or coalesce(p_actual->>'unit','') = '' then
      raise exception 'verified actual failed quantity or canonical identity checks' using errcode = '22023';
    end if;
    insert into public.factory_production_actuals(
      workspace_id,device_id,equipment_event_id,source_event_id,source_sequence,source_system,asset_canonical_id,
      order_canonical_id,work_centre_canonical_id,operation_canonical_id,good_quantity,scrap_quantity,
      unit,occurred_at,verified_at,verification_basis
    ) values (
      v_event.workspace_id,v_event.device_id,v_event.id,v_event.source_event_id,v_event.source_sequence,v_event.source_system,
      v_event.asset_canonical_id,p_actual->>'orderCanonicalId',p_actual->>'workCentreCanonicalId',
      p_actual->>'operationCanonicalId',v_good,v_scrap,p_actual->>'unit',v_event.occurred_at,
      coalesce((p_actual->>'verifiedAt')::timestamptz,now()),
      coalesce(p_normalized->'verificationBasis','{}'::jsonb)
    ) on conflict (equipment_event_id) do nothing;
  end if;
  update public.factory_equipment_events set verification_status=p_verification_status,
    normalized=coalesce(p_normalized,normalized),error_reason=nullif(left(coalesce(p_error_reason,''),500),'')
    where id=p_event;
  return jsonb_build_object('status',p_verification_status,'event_id',p_event);
end $$;

revoke all on function public.factory_event_device_create(uuid,text,text,text) from public, anon;
grant execute on function public.factory_event_device_create(uuid,text,text,text) to authenticated;
revoke all on function public.factory_event_device_rotate_token(uuid) from public, anon;
grant execute on function public.factory_event_device_rotate_token(uuid) to authenticated;
revoke all on function public.factory_event_device_revoke(uuid) from public, anon;
grant execute on function public.factory_event_device_revoke(uuid) to authenticated;
revoke all on function public.factory_equipment_ingest_batch(uuid,jsonb,timestamptz) from public, anon, authenticated;
grant execute on function public.factory_equipment_ingest_batch(uuid,jsonb,timestamptz) to service_role;
revoke all on function public.factory_equipment_commit_event(uuid,text,jsonb,text,jsonb) from public, anon, authenticated;
grant execute on function public.factory_equipment_commit_event(uuid,text,jsonb,text,jsonb) to service_role;
