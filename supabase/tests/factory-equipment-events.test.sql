-- Device token, sequence integrity, verified actual creation and RLS tests.
\set ON_ERROR_STOP on

set role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000004', false);
select public.factory_workspace_create('Equipment Event Test') ->> 'id' as wid \gset
reset role;

-- Seed one registered asset into the factory model so device provisioning can bind to it.
update public.factory_workspaces
set profile = jsonb_set(
  profile, '{site}',
  coalesce(profile->'site','{}'::jsonb) || jsonb_build_object(
    'masterData', jsonb_build_object(
      'schemaVersion',1,
      'entities',jsonb_build_array(jsonb_build_object(
        'canonicalId','hal:asset:equipment-test','entityType','asset','name','CNC robot',
        'localRef','asset:asset-1','status','active'
      )),
      'externalMappings','[]'::jsonb
    )
  ), true
)
where id=:'wid'::uuid;

set role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000004', false);
select public.factory_event_device_create(:'wid'::uuid,'CNC edge gateway','MES','hal:asset:equipment-test') as device_json \gset
select (:'device_json'::jsonb->>'device_id') as did, (:'device_json'::jsonb->>'token') as token \gset
select set_config('test.workspace_id', :'wid', false);
select set_config('test.device_id', :'did', false);
select set_config('test.device_token', :'token', false);
reset role;
select encode(extensions.digest(convert_to(:'token','UTF8'),'sha256'),'hex') as token_hash \gset
set role authenticated;
select set_config('test.device_token_hash', :'token_hash', false);

do $$ begin
  assert (select token_hash=current_setting('test.device_token_hash') from public.factory_event_devices where id=current_setting('test.device_id')::uuid),
    'only a digest of the one-time token is stored';
  assert (select char_length(current_setting('test.device_token')) >= 50),
    'device token has high entropy';
end $$;

-- Viewer can read the device but cannot provision, rotate or revoke it.
select public.factory_workspace_add_member(:'wid'::uuid,'eeeeeeee-0000-0000-0000-000000000005','viewer');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-0000-0000-0000-000000000005', false);
do $$ begin
  assert (select count(*) from public.factory_event_devices where id=current_setting('test.device_id')::uuid)=1,
    'workspace viewer can read device metadata';
  begin
    perform public.factory_event_device_rotate_token(current_setting('test.device_id')::uuid);
    raise exception 'viewer rotated a device token';
  exception when insufficient_privilege then null;
  end;
end $$;

-- The device service can ingest out-of-order batches, hold gaps and release them when filled.
reset role;
set role service_role;
select set_config('request.jwt.claim.role','service_role',false);
select public.factory_equipment_ingest_batch(
  current_setting('test.device_id')::uuid,
  '[
    {"eventId":"evt-1","sequence":1,"occurredAt":"2026-12-15T10:00:00Z","eventType":"cycle_completed","clockSyncStatus":"synced","clockOffsetMs":0,"orderExternalId":"WO-1","workCentreExternalId":"WC-1","operationExternalId":"OP-1","goodQuantity":10,"scrapQuantity":1,"unit":"units"},
    {"eventId":"evt-3","sequence":3,"occurredAt":"2026-12-15T10:00:03Z","eventType":"cycle_completed","clockSyncStatus":"synced","clockOffsetMs":0,"orderExternalId":"WO-1","workCentreExternalId":"WC-1","operationExternalId":"OP-1","goodQuantity":12,"scrapQuantity":0,"unit":"units"}
  ]'::jsonb,'2026-12-15T10:00:04Z'::timestamptz
) as first_batch \gset
do $$ begin
  assert (select processing_status='accepted' from public.factory_equipment_events where device_id=current_setting('test.device_id')::uuid and source_event_id='evt-1'),
    'first event establishes sequence baseline';
  assert (select processing_status='pending_sequence' from public.factory_equipment_events where device_id=current_setting('test.device_id')::uuid and source_event_id='evt-3'),
    'sequence gap remains pending';
end $$;

select public.factory_equipment_ingest_batch(
  current_setting('test.device_id')::uuid,
  '[{"eventId":"evt-2","sequence":2,"occurredAt":"2026-12-15T10:00:02Z","eventType":"cycle_completed","clockSyncStatus":"synced","clockOffsetMs":0,"orderExternalId":"WO-1","workCentreExternalId":"WC-1","operationExternalId":"OP-1","goodQuantity":11,"scrapQuantity":0,"unit":"units"}]'::jsonb,
  '2026-12-15T10:00:05Z'::timestamptz
) as second_batch \gset
do $$ begin
  assert (select count(*)=3 from public.factory_equipment_events where device_id=current_setting('test.device_id')::uuid and processing_status='accepted'),
    'filling a gap releases the contiguous event sequence';
  assert (select last_sequence=3 from public.factory_event_devices where id=current_setting('test.device_id')::uuid),
    'device sequence checkpoint advances contiguously';
end $$;

select public.factory_equipment_ingest_batch(
  current_setting('test.device_id')::uuid,
  '[{"eventId":"evt-1","sequence":1,"occurredAt":"2026-12-15T10:00:00Z","eventType":"cycle_completed"}]'::jsonb,
  '2026-12-15T10:00:06Z'::timestamptz
) as duplicate_batch \gset
select set_config('test.duplicate_batch', :'duplicate_batch', false);
do $$ begin
  assert (current_setting('test.duplicate_batch')::jsonb->>'duplicates')::int=1, 'event ID duplicate is idempotent';
end $$;

select public.factory_equipment_ingest_batch(
  current_setting('test.device_id')::uuid,
  '[{"eventId":"evt-conflict","sequence":2,"occurredAt":"2026-12-15T10:00:02Z","eventType":"cycle_completed"}]'::jsonb,
  '2026-12-15T10:00:07Z'::timestamptz
) as conflict_batch \gset
select set_config('test.conflict_batch', :'conflict_batch', false);
do $$ begin
  assert (current_setting('test.conflict_batch')::jsonb->>'sequence_conflicts')::int=1, 'different event ID cannot reuse a device sequence';
end $$;

-- Only the service-role processor can commit a verified production actual.
select id as event_id from public.factory_equipment_events
select set_config('test.event_id', :'event_id', false);
where device_id=current_setting('test.device_id')::uuid and source_event_id='evt-1' \gset
select public.factory_equipment_commit_event(
  :'event_id'::uuid,'verified',
  '{"verificationBasis":{"sequenceStatus":"in_order","clockStatus":"good","referenceStatus":"matched","unitStatus":"matched"}}'::jsonb,
  null,
  '{"assetCanonicalId":"hal:asset:equipment-test","orderCanonicalId":"hal:order:1","workCentreCanonicalId":"hal:wc:1","operationCanonicalId":"hal:op:1","goodQuantity":10,"scrapQuantity":1,"unit":"units","verifiedAt":"2026-12-15T10:00:08Z"}'::jsonb
);
select public.factory_equipment_commit_event(
  :'event_id'::uuid,'verified',
  '{"verificationBasis":{"sequenceStatus":"in_order","clockStatus":"good","referenceStatus":"matched","unitStatus":"matched"}}'::jsonb,
  null,
  '{"assetCanonicalId":"hal:asset:equipment-test","orderCanonicalId":"hal:order:1","workCentreCanonicalId":"hal:wc:1","operationCanonicalId":"hal:op:1","goodQuantity":10,"scrapQuantity":1,"unit":"units","verifiedAt":"2026-12-15T10:00:08Z"}'::jsonb
);
do $$ begin
  assert (select count(*)=1 from public.factory_production_actuals where equipment_event_id=current_setting('test.event_id')::uuid),
    'verified actual is idempotent';
  assert (select source_sequence=1 and good_quantity=10 and scrap_quantity=1 from public.factory_production_actuals where equipment_event_id=current_setting('test.event_id')::uuid),
    'actual retains source sequence and quantities';
end $$;

-- Authenticated users cannot call the privileged commit RPC or write actuals.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000004', false);
select set_config('test.event_id', :'event_id', false);
do $$ begin
  begin
    perform public.factory_equipment_commit_event(current_setting('test.event_id')::uuid,'informational');
    raise exception 'authenticated user committed an event';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.factory_production_actuals(workspace_id,device_id,equipment_event_id,source_event_id,source_sequence,source_system,asset_canonical_id,order_canonical_id,work_centre_canonical_id,operation_canonical_id,good_quantity,scrap_quantity,unit,occurred_at,verified_at)
    values(current_setting('test.workspace_id')::uuid,current_setting('test.device_id')::uuid,current_setting('test.event_id')::uuid,'forged',99,'MES','hal:asset:equipment-test','x','y','z',1,0,'units',now(),now());
    raise exception 'authenticated user inserted an actual';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*)=1 from public.factory_production_actuals where equipment_event_id=current_setting('test.event_id')::uuid),
    'workspace owner can read verified actual';
end $$;

-- Owner rotates and revokes the one-time device credential.
select public.factory_event_device_rotate_token(current_setting('test.device_id')::uuid) as rotated_json \gset
select (:'rotated_json'::jsonb->>'token') as rotated_token \gset
do $$ begin
  assert (select token_hash <> current_setting('test.device_token_hash') from public.factory_event_devices where id=current_setting('test.device_id')::uuid),
    'rotation invalidates the previous credential';
end $$;
select public.factory_event_device_revoke(current_setting('test.device_id')::uuid);
do $$ begin
  assert (select status='revoked' and token_hash is null from public.factory_event_devices where id=current_setting('test.device_id')::uuid),
    'revocation disables the device token';
end $$;
\echo ALL FACTORY EQUIPMENT EVENT TESTS PASSED
