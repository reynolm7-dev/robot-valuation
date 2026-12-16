-- Read-only connector credential isolation, workspace RLS and source staging tests.
\set ON_ERROR_STOP on

-- Existing test identities are created by factory-workspaces.test.sql.
set role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000004', false);
select public.factory_workspace_create('ERP Connector Test') ->> 'id' as wid \gset
select public.factory_source_connection_create(
  :'wid'::uuid, 'ERP production orders', 'SAP-QA', 'https://erp.example.com/odata/v4',
  'ProductionOrders', 'production_order', 'OrderId', 'ModifiedAt',
  '{"name":"OrderName","productExternalId":"ProductId","quantity":"PlannedQuantity","unit":"Unit","status":"Status"}'::jsonb,
  100, 'fake-token-should-never-be-returned'
) as cid \gset
select public.factory_workspace_create('Other Connector Workspace') ->> 'id' as other_wid \gset

-- Owner can read safe connection metadata; the raw credential is not a column or API field.
select set_config('test.workspace_id', :'wid', false);
select set_config('test.connection_id', :'cid', false);
select set_config('test.other_workspace_id', :'other_wid', false);
do $$ declare j jsonb;
begin
  select to_jsonb(c) into j from public.factory_source_connections c where id=current_setting('test.connection_id')::uuid;
  assert j is not null, 'owner can read connection metadata';
  assert not (j ? 'access_token'), 'credential is not exposed as a connection column';
  assert j ? 'secret_id', 'only opaque Vault reference is stored';
end $$;

-- Authenticated users cannot invoke the secret getter.
do $$ begin
  begin
    perform public.factory_source_secret(current_setting('test.connection_id')::uuid);
    raise exception 'authenticated user read a Vault secret';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Viewer can read but cannot create or rotate connections.
select public.factory_workspace_add_member(:'wid'::uuid, 'eeeeeeee-0000-0000-0000-000000000005', 'viewer');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-0000-0000-0000-000000000005', false);
do $$ begin
  assert (select count(*) from public.factory_source_connections where id=current_setting('test.connection_id')::uuid) = 1,
    'viewer can read connection metadata';
  begin
    perform public.factory_source_connection_rotate_secret(current_setting('test.connection_id')::uuid, 'not-allowed');
    raise exception 'viewer rotated a credential';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Promote to editor: editors can configure/rotate, but cannot delete the connection.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000004', false);
select public.factory_workspace_add_member(:'wid'::uuid, 'eeeeeeee-0000-0000-0000-000000000005', 'editor');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-0000-0000-0000-000000000005', false);
select public.factory_source_connection_rotate_secret(current_setting('test.connection_id')::uuid, 'rotated-token');
do $$ begin
  begin
    perform public.factory_source_connection_delete(current_setting('test.connection_id')::uuid);
    raise exception 'editor deleted a connection';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Outsider cannot read the workspace's connection metadata.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'ffffffff-0000-0000-0000-000000000006', false);
do $$ begin
  assert (select count(*) from public.factory_source_connections where id=current_setting('test.connection_id')::uuid) = 0,
    'outsider cannot read connections';
end $$;

-- Edge/service role can read the rotated Vault credential and write imported records.
reset role;
set role service_role;
select set_config('request.jwt.claim.role', 'service_role', false);
do $$ begin
  assert public.factory_source_secret(current_setting('test.connection_id')::uuid) = 'rotated-token',
    'service role reads only the stored Vault secret';
end $$;
do $$ begin
  begin
    insert into public.factory_source_sync_runs(workspace_id,connection_id,status)
    values (current_setting('test.other_workspace_id')::uuid,current_setting('test.connection_id')::uuid,'running');
    raise exception 'cross-workspace source run was accepted';
  exception when foreign_key_violation then null;
  end;
end $$;
insert into public.factory_source_sync_runs(workspace_id,connection_id,status)
values (current_setting('test.workspace_id')::uuid,current_setting('test.connection_id')::uuid,'running')
returning id as run_id \gset
do $$ begin
  begin
    insert into public.factory_source_sync_runs(workspace_id,connection_id,status)
    values (current_setting('test.workspace_id')::uuid,current_setting('test.connection_id')::uuid,'running');
    raise exception 'parallel sync run was accepted';
  exception when unique_violation then null;
  end;
end $$;
insert into public.factory_source_records(
  workspace_id,connection_id,sync_run_id,entity_type,external_id,source_hash,payload,normalized,mapping_status
) values (
  current_setting('test.workspace_id')::uuid,current_setting('test.connection_id')::uuid,:'run_id'::uuid,
  'production_order','ERP-PO-1',repeat('a',64),'{"OrderId":"ERP-PO-1"}'::jsonb,
  '{"name":"PO-1","quantity":100}'::jsonb,'unmatched'
);

-- Owner sees the staged source record and can remove the connection, which removes its secret and staging data.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000004', false);
do $$ begin
  assert (select count(*) from public.factory_source_records where connection_id=current_setting('test.connection_id')::uuid) = 1,
    'owner can read staged source records';
end $$;
select public.factory_source_connection_delete(current_setting('test.connection_id')::uuid);
reset role;
do $$ begin
  assert not exists (select 1 from public.factory_source_connections where id=current_setting('test.connection_id')::uuid),
    'connection deleted';
  assert not exists (select 1 from public.factory_source_records where connection_id=current_setting('test.connection_id')::uuid),
    'source records cascade with connection';
  assert not exists (select 1 from vault.secrets where name='halberd-source-' || current_setting('test.connection_id')),
    'Vault credential deleted with connection';
end $$;
\echo ALL FACTORY SOURCE CONNECTOR TESTS PASSED
