-- Factory workspace ownership, membership, revision and concurrency tests.
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values
 ('dddddddd-0000-0000-0000-000000000004', 'owner@example.com', '{}'),
 ('eeeeeeee-0000-0000-0000-000000000005', 'editor@example.com', '{}'),
 ('ffffffff-0000-0000-0000-000000000006', 'outsider@example.com', '{}');

-- Owner creates a planned factory before any monitoring site/equipment exists.
set role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000004', false);
select public.factory_workspace_create('Northstar Robotics') ->> 'id' as wid \gset
select set_config('test.workspace_id', :'wid', false);
\echo Workspace created: :wid

-- Owner adds a viewer, then the viewer can read but cannot save.
select public.factory_workspace_add_member(:'wid'::uuid, 'eeeeeeee-0000-0000-0000-000000000005', 'viewer');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-0000-0000-0000-000000000005', false);
do $$ begin
  assert (select count(*) from public.factory_workspaces) = 1, 'viewer can read shared workspace';
  begin
    perform public.factory_workspace_save_profile(
      current_setting('test.workspace_id')::uuid, '{}'::jsonb, 1
    );
    raise exception 'viewer saved profile';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Unrelated account cannot see the workspace or its revisions.
set role authenticated;
select set_config('request.jwt.claim.sub', 'ffffffff-0000-0000-0000-000000000006', false);
do $$ begin
  assert (select count(*) from public.factory_workspaces) = 0, 'outsider cannot read workspace';
  assert (select count(*) from public.factory_workspace_revisions) = 0, 'outsider cannot read revisions';
end $$;
reset role;

-- Owner promotes the collaborator to editor; editor saves a complete snapshot.
set role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000004', false);
select public.factory_workspace_add_member(:'wid'::uuid, 'eeeeeeee-0000-0000-0000-000000000005', 'editor');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-0000-0000-0000-000000000005', false);
select profile as original_profile from public.factory_workspaces where id = :'wid'::uuid \gset
select public.factory_workspace_save_profile(
  :'wid'::uuid,
  jsonb_set(:'original_profile'::jsonb, '{industry}', '"Robotics"'),
  1
) ->> 'version' as saved_version \gset
select set_config('test.saved_version', :'saved_version', false);
do $$ begin
  assert current_setting('test.saved_version') = '2', 'profile increments to version 2';
end $$;
reset role;

-- Stale writes are rejected and both saved versions remain readable to members.
set role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000004', false);
do $$ begin
  assert (select profile_version from public.factory_workspaces where id = current_setting('test.workspace_id')::uuid) = 2,
    'workspace version updated';
  assert (select count(*) from public.factory_workspace_revisions where workspace_id = current_setting('test.workspace_id')::uuid) = 2,
    'both immutable revisions exist';
  begin
    perform public.factory_workspace_save_profile(
      current_setting('test.workspace_id')::uuid,
      (select profile from public.factory_workspaces where id = current_setting('test.workspace_id')::uuid),
      1
    );
    raise exception 'stale version was accepted';
  exception when serialization_failure then null;
  end;
end $$;
reset role;
\echo ALL FACTORY WORKSPACE TESTS PASSED
