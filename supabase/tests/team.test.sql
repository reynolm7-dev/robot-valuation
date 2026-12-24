-- Tests for team.sql. Runs after records.test.sql ('Self serve A' with member ...a1). Uses a site of its own besides.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_team (site uuid, other uuid, name text);
grant all on t_team to authenticated, anon;
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000' || x)::uuid, 'team-' || x || '@example.test' from unnest(array['b1','b2','b3','b4','b5','b6']) x on conflict do nothing;

-- What the file does to the members a site already has. Two sites as they are before it runs: no roles yet.
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000' || x)::uuid, 'team-' || x || '@example.test' from unnest(array['c1','c2','c3','c4','c5']) x on conflict do nothing;
insert into public.monitor_sites (id, name, token_sha256, created_by) values
  ('00000000-0000-0000-0000-00000000c001', 'Made by c2', repeat('c1', 32), '00000000-0000-0000-0000-0000000000c2'),
  ('00000000-0000-0000-0000-00000000c002', 'No creator', repeat('c2', 32), null);
alter table public.monitor_site_members alter column role drop not null;
insert into public.monitor_site_members (site_id, user_id, added_at) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000c1', now() - interval '3 days'),
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000c2', now() - interval '2 days'),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-0000000000c4', now() - interval '1 day'),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-0000000000c3', now() - interval '9 days');
update public.monitor_site_members set role = null, approve_limit = null where site_id::text like '%c00_';
\ir ../team.sql
set client_min_messages = warning;
do $$ declare r text; begin
  select string_agg(right(user_id::text, 2) || ':' || role || ':' || coalesce(approve_limit::text, '-'), ' ' order by user_id) into r
    from public.monitor_site_members where site_id::text like '%c00_';
  assert r = 'c1:manager:- c2:owner:- c3:owner:- c4:manager:-', r;
  -- Someone staff add later is a manager; the first person on a site is its owner.
  insert into public.monitor_site_members (site_id, user_id) values ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000c5');
  assert (select role from public.monitor_site_members where user_id = '00000000-0000-0000-0000-0000000000c5') = 'manager', 'added later';
end $$;
-- An existing member keeps their work, approvals of any size included, and cannot remove anyone or delete the site.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$ declare s uuid := '00000000-0000-0000-0000-00000000c001'; begin
  perform public.monitor_save_record(s, 'approval', 'e1', '{"answer":"yes"}');
  perform public.monitor_save_settings(s, '{"findings":[{"id":"f1","answer":"right"}],"work":[{"id":"w1","state":"open","source":"person","issue":"R1:Safety stops"}]}');
  begin perform public.monitor_remove_member(s, '00000000-0000-0000-0000-0000000000c2'); raise exception 'removed the creator'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_delete_preview(s); raise exception 'previewed'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000c2', 'viewer'); raise exception 'demoted the creator'; exception when insufficient_privilege then null; end;
end $$;
-- A sole owner cannot delete their account until another is named, and is told what to do.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', false);
do $$ begin
  begin perform public.delete_my_account(); raise exception 'left the site ownerless';
  exception when sqlstate '22023' then assert sqlerrm ~ 'Made by c2' and sqlerrm ~ 'owner first', sqlerrm; end;
  perform public.monitor_set_role('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000c1', 'owner');
  perform public.delete_my_account();
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  assert (select count(*) from public.monitor_site_members where site_id = '00000000-0000-0000-0000-00000000c001' and role = 'owner') = 1, 'one owner left';
  delete from public.monitor_sites where id::text like '%c00_';
end $$;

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
  perform public.monitor_save_record(s, 'approval', 'm3', '{"answer":"changes"}');
  begin perform public.monitor_save_record(s, 'approval', 'n1', '{"answer":"yes","eur":null}'); raise exception 'approved a null amount'; exception when sqlstate '22023' then assert sqlerrm ~ 'no amount', sqlerrm; end;
  begin perform public.monitor_save_record(s, 'approval', 'n2', '{"answer":"yes"}'); raise exception 'approved with no amount'; exception when sqlstate '22023' then null; end;
  -- A yes in the settings carries no amount, so it cannot be checked against a limit.
  begin perform public.monitor_save_settings(s, '{"findings":[{"id":"f1","answer":"right"}]}'); raise exception 'a limit passed by a finding'; exception when insufficient_privilege then assert sqlerrm ~ 'no amount', sqlerrm; end;
  begin perform public.monitor_save_record(s, 'approval', 'm4', '{"answer":"yes","eur":500.01}'); raise exception 'over the limit'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_record(s, 'approval', 'm5', '{"answer":"yes","eur":-800}'); raise exception 'over the limit, negative'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_record(s, 'approval', 'm6', '{"answer":"yes","eur":"9000"}'); raise exception 'an amount in words'; exception when sqlstate '22023' then null; end;
  begin perform public.monitor_save_record(s, 'approval', 'm7', '{"eur":9000}'); raise exception 'no answer given'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_record(s, 'approval', 'm1', '{"answer":"no"}', 1); raise exception 'a past decision changed'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b2', 'owner'); raise exception 'promoted themselves'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_create_invite(s, 'viewer'); raise exception 'manager invited'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_export_site(s); raise exception 'manager exported'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_delete_site(s, 'Team test site', '{}'); raise exception 'manager deleted the site'; exception when insufficient_privilege then null; end;
  perform public.monitor_create_api_key(s, 'from the manager', 'read');
end $$;
-- A technician works the site but approves nothing.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
do $$ declare s uuid := (select site from t_team); begin
  perform public.monitor_save_record(s, 'stock', 'bar', '{"qty":4}');
  perform public.monitor_save_settings(s, '{"timezone":"Europe/Dublin","jobs":[{"id":"j1","name":"Brackets","qty":10,"start":"2026-12-01"}]}');
  perform public.monitor_add_comment(s, 'site', 'checked');
  -- A technician may say a problem is not one, add a plain to-do or mark a service done, and may not say yes to anything.
  perform public.monitor_save_settings(s, '{"timezone":"Europe/Dublin","jobs":[{"id":"j1","name":"Brackets","qty":10,"start":"2026-12-01"}],"findings":[{"id":"f0","answer":"wrong"}],"work":[{"id":"p","state":"open","source":"person"},{"id":"v","state":"done","source":"person","issue":"R1:service"}]}');
  begin perform public.monitor_save_settings(s, '{"findings":[{"id":"f1","answer":"right"}]}'); raise exception 'technician said yes to a finding'; exception when insufficient_privilege then assert sqlerrm ~ 'cannot approve', sqlerrm; end;
  begin perform public.monitor_save_settings(s, '{"findings":[{"id":"f0","answer":"partly"}]}'); raise exception 'technician turned a no into a yes'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_settings(s, '{"work":[{"id":"w1","state":"open","source":"person","issue":"R1:Safety stops"}]}'); raise exception 'technician approved a repair'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_settings(s, '{"work":[{"id":"w2","state":"open","source":"halberd"}]}'); raise exception 'technician approved a suggestion'; exception when insufficient_privilege then null; end;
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
  begin perform public.monitor_delete_site(s, 'Team test site', '{}'); raise exception 'stranger deleted'; exception when insufficient_privilege then null; end;
  assert (select count(*) from public.monitor_sites where id = s) = 0, 'no other site is readable';
end $$;
reset role;
set role anon;
do $$ begin
  begin perform public.monitor_redeem_invite('AAAAA'); raise exception 'joined signed out'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_list_members((select site from t_team)); raise exception 'listed signed out'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Keys and links stop working when their maker may no longer make them.
reset role;
insert into public.monitor_reports (site_id, title, week_ending, html) select site, 'Week', date '2026-12-20', '<p>x</p>' from t_team;
create temp table t_link (what text, token text);
grant all on t_link to authenticated, anon;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ declare s uuid := (select site from t_team); begin
  insert into t_link values ('key', public.monitor_create_api_key(s, 'managers own', 'write')->>'key'),
    ('report', public.monitor_share_report((select id from public.monitor_reports where site_id = s))), ('job', public.monitor_share_job(s, 'j1'));
  assert public.halberd_api((select token from t_link where what = 'key'), 'site')->>'name' = 'Team test site', 'the key works';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ declare s uuid := (select site from t_team); begin
  perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b2', 'technician');
  begin perform public.halberd_api((select token from t_link where what = 'key'), 'site'); raise exception 'a demoted manager''s key worked'; exception when sqlstate '28000' then null; end;
  assert public.monitor_shared_job((select token from t_link where what = 'job')) is not null, 'a technician''s link still works';
  perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b2', 'viewer');
  assert public.monitor_shared_job((select token from t_link where what = 'job')) is null, 'a viewer''s job link ended';
  assert (select count(*) from public.monitor_shared_report((select token from t_link where what = 'report'))) = 0, 'a viewer''s report link ended';
  perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b2', 'manager', 500);
  assert (select count(*) from public.monitor_site_activity(s, 100) a where a.what ~ 'role') >= 1, 'role changes are in the log';
end $$;

-- A viewer takes nothing back either, their own old comments included.
do $$ declare s uuid := (select site from t_team); begin perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b3', 'viewer'); end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
do $$ declare s uuid := (select site from t_team); c bigint; begin
  select a.id into c from public.monitor_site_activity(s, 100) a where a.what = 'checked';
  assert c is not null, 'the comment is there';
  begin perform public.monitor_delete_comment(s, c); raise exception 'viewer deleted a comment'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ begin perform public.monitor_set_role((select site from t_team), '00000000-0000-0000-0000-0000000000b3', 'technician'); end $$;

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
  perform public.monitor_save_settings(s, '{"jobs":[{"id":"j1","name":"Brackets","qty":10,"start":"2026-12-01"}],"hooks":{"chat":"https://chat.example.test/secret-address"}}');
  assert public.monitor_export_site(s)::text !~ 'secret-address', 'no webhook address leaves';
  perform public.monitor_export_uploads(s);
  begin perform public.monitor_delete_site(s, 'team test site', public.monitor_delete_preview(s)); raise exception 'deleted on a near name'; exception when sqlstate '22023' then null; end;
end $$;
-- A member may leave; an account may be deleted, a viewer's too, and its records stay.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', false);
do $$ begin perform public.monitor_remove_member((select site from t_team), '00000000-0000-0000-0000-0000000000b4'); end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
do $$ begin
  insert into t_link values ('gone', public.monitor_share_job((select site from t_team), 'j1'));
  assert public.monitor_shared_job((select token from t_link where what = 'gone')) is not null, 'the link works';
  perform public.delete_my_account();
  assert public.monitor_shared_job((select token from t_link where what = 'gone')) is null, 'a deleted account''s link ended';
end $$;
reset role;
do $$ declare s uuid := (select site from t_team); begin
  assert (select count(*) from public.monitor_records where site_id = s and id = 'bar') = 1, 'the work stays';
  assert (select count(*) from public.monitor_site_members where site_id = s) = 2, 'two left';
end $$;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ declare s uuid := (select site from t_team); seen jsonb; begin
  seen := public.monitor_delete_preview(s);
  assert (seen->>'people')::int = 2 and (seen->>'records')::int >= 4, seen::text;
  begin perform public.monitor_delete_site(s, 'Team test site', null); raise exception 'deleted unseen'; exception when sqlstate '22023' then null; end;
  perform public.monitor_save_record(s, 'stock', 'late', '{}');
  begin perform public.monitor_delete_site(s, 'Team test site', seen); raise exception 'deleted more than was shown'; exception when sqlstate '22023' then assert sqlerrm ~ 'changed', sqlerrm; end;
  perform public.monitor_delete_site(s, 'Team test site', public.monitor_delete_preview(s));
end $$;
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
