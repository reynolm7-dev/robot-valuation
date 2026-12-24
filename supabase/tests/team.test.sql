-- Tests for team.sql. Runs after records.test.sql ('Self serve A' with member ...a1). Uses a site of its own besides.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_team (site uuid, other uuid, name text);
grant all on t_team to authenticated, anon;
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000' || x)::uuid, 'team-' || x || '@example.test' from unnest(array['b1','b2','b3','b4','b5','b6']) x on conflict do nothing;

-- Everyone who was a member before is an owner.
do $$ begin assert (select count(*) from public.monitor_site_members where role <> 'owner') = 0, 'existing members are owners'; end $$;

set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ begin
  insert into t_team (site, name) values ((public.monitor_create_my_site('Team test site')->>'id')::uuid, 'Team test site');
  update t_team set other = (public.monitor_create_my_site('Team other site')->>'id')::uuid;
end $$;

-- Invites: an owner makes them, each works once, and runs out.
create temp table t_code (who text, code text);
grant all on t_code to authenticated;
do $$ declare s uuid := (select site from t_team); r jsonb; begin
  assert (select role from public.monitor_list_members(s)) = 'owner', 'the creator is the owner';
  insert into t_code values ('manager', public.monitor_create_invite(s, 'manager', 500)->>'code'),
    ('tech', public.monitor_create_invite(s, 'technician')->>'code'), ('viewer', public.monitor_create_invite(s, 'viewer')->>'code'),
    ('late', public.monitor_create_invite(s, 'owner')->>'code');
  assert (select code from t_code where who = 'manager') ~ '^[0-9A-F]{5}(-[0-9A-F]{5}){3}$', 'a readable code';
  begin perform public.monitor_create_invite(s, 'manager'); raise exception 'manager without a limit'; exception when sqlstate '22023' then null; end;
  begin perform public.monitor_create_invite(s, 'boss'); raise exception 'no such role'; exception when sqlstate '22023' then null; end;
  begin perform public.monitor_create_invite(s, 'viewer', null, 60); raise exception 'too long'; exception when sqlstate '22023' then null; end;
  begin perform count(*) from public.monitor_invites; raise exception 'read the invites'; exception when insufficient_privilege then null; end;
  assert (select count(*) from public.monitor_list_invites(s)) = 4, 'four codes waiting';
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from public.monitor_invites i, t_code c where i.code_sha256 = c.code), 'only a hash is kept';
  update public.monitor_invites set expires_at = now() - interval '1 minute' where role = 'owner' and site_id = (select site from t_team);
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ declare r jsonb; begin
  r := public.monitor_redeem_invite(lower((select code from t_code where who = 'manager')));
  assert r->>'role' = 'manager' and r->>'name' = 'Team test site', r::text;
  begin perform public.monitor_redeem_invite((select code from t_code where who = 'late')); raise exception 'an old code'; exception when sqlstate '22023' then null; end;
  begin perform public.monitor_redeem_invite((select code from t_code where who = 'tech')); raise exception 'joined twice'; exception when sqlstate '22023' then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
do $$ begin
  begin perform public.monitor_redeem_invite((select code from t_code where who = 'manager')); raise exception 'used twice'; exception when sqlstate '22023' then null; end;
  -- The code b2 was refused for is still good.
  assert public.monitor_redeem_invite((select code from t_code where who = 'tech'))->>'role' = 'technician', 'joined';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', false);
do $$ begin perform public.monitor_redeem_invite((select code from t_code where who = 'viewer')); end $$;

-- A manager approves up to their limit, and no further.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ declare s uuid := (select site from t_team); begin
  perform public.monitor_save_record(s, 'approval', 'm1', '{"answer":"yes","eur":500}');
  perform public.monitor_save_record(s, 'approval', 'm2', '{"answer":"no","eur":9000}');
  perform public.monitor_save_record(s, 'approval', 'm3', '{"answer":"yes","eur":null}');
  begin perform public.monitor_save_record(s, 'approval', 'm4', '{"answer":"yes","eur":500.01}'); raise exception 'over the limit'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_record(s, 'approval', 'm5', '{"answer":"yes","eur":-800}'); raise exception 'over the limit, negative'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_record(s, 'approval', 'm6', '{"answer":"yes","eur":"9000"}'); raise exception 'an amount in words'; exception when sqlstate '22023' then null; end;
  begin perform public.monitor_save_record(s, 'approval', 'm7', '{"eur":9000}'); raise exception 'no answer given'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_record(s, 'approval', 'm1', '{"answer":"no"}', 1); raise exception 'a past decision changed'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b2', 'owner'); raise exception 'promoted themselves'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_create_invite(s, 'viewer'); raise exception 'manager invited'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_export_site(s); raise exception 'manager exported'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_delete_site(s, 'Team test site'); raise exception 'manager deleted the site'; exception when insufficient_privilege then null; end;
  perform public.monitor_create_api_key(s, 'from the manager', 'read');
end $$;
-- A technician works the site but approves nothing.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
do $$ declare s uuid := (select site from t_team); begin
  perform public.monitor_save_record(s, 'stock', 'bar', '{"qty":4}');
  perform public.monitor_save_settings(s, '{"timezone":"Europe/Dublin","jobs":[{"id":"j1","name":"Brackets","qty":10}]}');
  perform public.monitor_add_comment(s, 'site', 'checked');
  begin perform public.monitor_save_record(s, 'approval', 't1', '{"answer":"yes","eur":1}'); raise exception 'technician approved'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_record(s, 'approval', 't2', '{"answer":"no"}'); raise exception 'technician refused'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_create_api_key(s, 'from the technician', 'write'); raise exception 'technician made a key'; exception when insufficient_privilege then null; end;
  assert (select count(*) from public.monitor_list_records(s, array['approval'])) = 3, 'reads the decisions';
end $$;
-- A viewer reads and changes nothing.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', false);
do $$ declare s uuid := (select site from t_team); begin
  assert (select count(*) from public.monitor_list_records(s, array['stock'])) = 1, 'reads';
  assert (select count(*) from public.monitor_list_members(s)) = 4, 'sees who is on the site';
  assert (select settings->>'timezone' from public.monitor_sites where id = s) = 'Europe/Dublin', 'reads the settings';
  begin perform public.monitor_save_record(s, 'stock', 'x', '{}'); raise exception 'viewer added'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_record(s, 'stock', 'bar', '{}', 1); raise exception 'viewer changed'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_remove_record(s, 'stock', 'bar', 1); raise exception 'viewer removed'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_settings(s, '{}'); raise exception 'viewer saved settings'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_add_comment(s, 'site', 'hi'); raise exception 'viewer commented'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_log_activity(s, 'did a thing'); raise exception 'viewer logged'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_share_job(s, 'j1'); raise exception 'viewer shared'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_create_api_key(s, 'from the viewer', 'read'); raise exception 'viewer made a key'; exception when insufficient_privilege then null; end;
end $$;
-- Someone on no site, and someone signed out, get nothing.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b5', false);
do $$ declare s uuid := (select site from t_team); begin
  begin perform public.monitor_list_members(s); raise exception 'stranger listed'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b5', 'owner'); raise exception 'stranger joined'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_export_site(s); raise exception 'stranger exported'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_delete_site(s, 'Team test site'); raise exception 'stranger deleted'; exception when insufficient_privilege then null; end;
  assert (select count(*) from public.monitor_sites where id = s) = 0, 'no other site is readable';
end $$;
reset role;
set role anon;
do $$ begin
  begin perform public.monitor_redeem_invite('AAAAA'); raise exception 'joined signed out'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_list_members((select site from t_team)); raise exception 'listed signed out'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- The owner manages the team, keeps an owner, exports and deletes.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ declare s uuid := (select site from t_team); e jsonb; begin
  begin perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b1', 'viewer'); raise exception 'no owner left'; exception when sqlstate '22023' then null; end;
  begin perform public.monitor_remove_member(s, '00000000-0000-0000-0000-0000000000b1'); raise exception 'last owner left'; exception when sqlstate '22023' then null; end;
  begin perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b2', 'manager'); raise exception 'manager without a limit'; exception when sqlstate '22023' then null; end;
  perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b2', 'manager', 1000);
  perform public.monitor_save_record(s, 'approval', 'o1', '{"answer":"yes","eur":999999}');
  e := public.monitor_export_site(s);
  assert e->'site'->>'name' = 'Team test site' and jsonb_array_length(e->'members') = 4 and jsonb_array_length(e->'records') >= 4, e::text;
  assert not (e->'site' ? 'token_sha256') and e::text !~ 'sha256', 'no hashes leave';
  perform public.monitor_export_uploads(s);
  begin perform public.monitor_delete_site(s, 'team test site'); raise exception 'deleted on a near name'; exception when sqlstate '22023' then null; end;
end $$;
-- A member may leave; an account may be deleted, a viewer's too, and its records stay.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', false);
do $$ begin perform public.monitor_remove_member((select site from t_team), '00000000-0000-0000-0000-0000000000b4'); end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
do $$ begin perform public.delete_my_account(); end $$;
reset role;
do $$ declare s uuid := (select site from t_team); begin
  assert (select count(*) from public.monitor_records where site_id = s and id = 'bar') = 1, 'the work stays';
  assert (select count(*) from public.monitor_site_members where site_id = s) = 2, 'two left';
end $$;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ begin perform public.monitor_delete_site((select site from t_team), 'Team test site'); end $$;
reset role; select set_config('request.jwt.claim.sub', '', false);
do $$ declare s uuid := (select site from t_team); o uuid := (select other from t_team); begin
  assert (select count(*) from public.monitor_sites where id = s) = 0, 'the site is gone';
  assert (select count(*) from public.monitor_records where site_id = s) + (select count(*) from public.monitor_record_log where site_id = s)
    + (select count(*) from public.monitor_activity where site_id = s) + (select count(*) from public.monitor_site_members where site_id = s)
    + (select count(*) from public.monitor_invites where site_id = s) + (select count(*) from public.monitor_api_keys where site_id = s) = 0, 'with all it held';
  assert (select count(*) from public.monitor_sites where id = o) = 1, 'the other site is untouched';
  delete from public.monitor_sites where id = o;
end $$;
select 'team.sql: all tests passed' as result;
