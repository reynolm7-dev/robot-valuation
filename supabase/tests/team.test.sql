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
-- Deleting your account always works. If you are the only owner and others remain, the highest role, then the
-- longest-standing, becomes owner, and it is recorded. c1 has been there longest, but c5 has the higher role.
reset role; select set_config('request.jwt.claim.sub', '', false);
update public.monitor_site_members set role = 'technician' where user_id = '00000000-0000-0000-0000-0000000000c1';
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', false);
do $$ begin perform public.delete_my_account(); end $$;
reset role; select set_config('request.jwt.claim.sub', '', false);
do $$ declare s uuid := '00000000-0000-0000-0000-00000000c001'; begin
  assert not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000c2'), 'the account is gone';
  assert (select string_agg(right(user_id::text, 2) || ':' || role, ' ' order by user_id) from public.monitor_site_members where site_id = s) = 'c1:technician c5:owner', 'the manager takes over';
  assert (select count(*) from public.monitor_activity a where a.site_id = s and a.what ~ 'team-c5 is now the owner') = 1, 'recorded';
end $$;
-- Two members of one role: the longest-standing. Then the only member left deletes theirs, as today.
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c3', false);
do $$ begin perform public.delete_my_account(); end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c4', false);
do $$ begin
  assert (select role from public.monitor_list_members('00000000-0000-0000-0000-00000000c002')) = 'owner', 'the last one left is the owner';
  perform public.delete_my_account();
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  assert (select count(*) from public.monitor_site_members where site_id = '00000000-0000-0000-0000-00000000c002') = 0, 'nobody left';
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
  -- No amount means no limit, and is asked for on purpose.
  r := public.monitor_create_invite(s, 'manager');
  assert (select i.approve_limit is null from public.monitor_list_invites(s) i where i.id = (r->>'id')::bigint), 'a manager with no limit';
  perform public.monitor_cancel_invite(s, (r->>'id')::bigint);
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

-- A plan is released by an owner or a manager; a technician promises stock and takes it back; a viewer does neither.
reset role; select set_config('request.jwt.claim.sub', '', false);
create temp table t_set as select settings from public.monitor_sites where id = (select site from t_team);
update public.monitor_sites set settings = settings || '{"jobs":[{"id":"j1","name":"J1"}]}' where id = (select site from t_team);
insert into public.monitor_records (site_id, kind, id, body, who) select site, 'item', 'bar', '{"name":"Bar","unit":"kg"}', 'x' from t_team;
insert into public.monitor_records (site_id, kind, id, body, who) select site, 'stock-move', 'c', '{"item":"bar","qty":100,"why":"count"}', 'x' from t_team;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
do $$ declare s uuid := (select site from t_team); begin
  perform public.monitor_reserve(s, '{"id":"t1","job":"j1","item":"bar","qty":10,"unit":"kg"}'); perform public.monitor_end_reservation(s, 't1');
  begin perform public.monitor_save_quote(s, 'q', 0, '{"customer":"Acme","name":"Bracket","qty":10}'); raise exception 'a technician wrote a quote'; exception when insufficient_privilege then assert sqlerrm ~ 'only an owner or a manager', sqlerrm; end;
  perform public.monitor_save_drawing(s, 'd', 0, '{"number":"D","rev":"A","name":"x"}'); perform public.monitor_move_drawing(s, 'd', 1, 1, 'review');
  begin perform public.monitor_move_drawing(s, 'd', 2, 1, 'approved'); raise exception 'a technician approved a drawing'; exception when insufficient_privilege then assert sqlerrm ~ 'only an owner or a manager', sqlerrm; end;
  begin perform public.monitor_list_quotes(s); raise exception 'a technician read the quotes'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_release_plan(s, 1, 'k', '{"orders":[{"job":"j1","name":"J1"}]}', '[]'); raise exception 'a technician released a plan'; exception when insufficient_privilege then assert sqlerrm ~ 'only an owner or a manager', sqlerrm; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', false);
do $$ declare s uuid := (select site from t_team); begin
  begin perform public.monitor_reserve(s, '{"id":"t2","job":"j1","item":"bar","qty":10,"unit":"kg"}'); raise exception 'a viewer promised stock'; exception when insufficient_privilege then null; end;
  assert jsonb_array_length(public.monitor_list_drawings(s)) = 1, 'a viewer reads the drawings';
  begin perform public.monitor_save_drawing(s, 'd2', 0, '{"number":"E","rev":"A","name":"x"}'); raise exception 'a viewer saved a drawing'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ begin assert (public.monitor_release_plan((select site from t_team), 1, 'k', '{"orders":[{"job":"j1","name":"J1","steps":[{"station":"l"}]}]}', '[{"id":"t3","job":"j1","item":"bar","qty":10,"unit":"kg"}]') ->> 'version') = '1', 'a manager releases';
  assert public.monitor_save_quote((select site from t_team), 'q', 0, '{"customer":"Acme","name":"Bracket","qty":10}') ->> 'number' = '1', 'a manager quotes';
  assert public.monitor_move_drawing((select site from t_team), 'd', 2, 1, 'approved') ->> 'state' = 'approved', 'a manager approves a drawing'; end $$;
-- What was done at a step is reported by anyone but a viewer, who reads it.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
do $$ begin perform public.monitor_report_step((select site from t_team), '{"id":"w1","job":"j1","step":1,"version":1,"n":0,"what":"start"}'); end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', false);
do $$ declare s uuid := (select site from t_team); begin
  assert jsonb_array_length(public.monitor_list_steps(s)) = 1, 'a viewer reads the steps';
  begin perform public.monitor_report_step(s, '{"id":"w2","job":"j1","step":1,"version":1,"n":1,"what":"count","good":1,"scrap":0}'); raise exception 'a viewer reported at a step'; exception when insufficient_privilege then null; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false);
update public.monitor_sites set settings = (select settings from t_set) where id = (select site from t_team);
delete from public.monitor_records where site_id = (select site from t_team) and (kind, id) in (('item', 'bar'), ('stock-move', 'c'));
do $$ begin assert (select state from public.monitor_reservations where id = 't3') = 'ended', 'an order taken off by nobody signed in frees its stock'; end $$;
set role authenticated;

-- A manager approves up to their limit, and no further.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ declare s uuid := (select site from t_team); begin
  perform public.monitor_save_record(s, 'approval', 'm1', '{"answer":"yes","eur":500}');
  perform public.monitor_save_record(s, 'approval', 'm2', '{"answer":"no","eur":9000}');
  perform public.monitor_save_record(s, 'approval', 'm3', '{"answer":"changes"}');
  begin perform public.monitor_save_record(s, 'approval', 'n1', '{"answer":"yes","eur":null}'); raise exception 'approved a null amount'; exception when sqlstate '22023' then assert sqlerrm ~ 'give the cost', sqlerrm; end;
  begin perform public.monitor_save_record(s, 'approval', 'n2', '{"answer":"yes"}'); raise exception 'approved with no amount'; exception when sqlstate '22023' then null; end;
  -- Saying a finding is real is not an approval, nor is a task you give yourself. A limited manager may say a problem
  -- is not one or leave it, and approves a repair for someone else only with its cost, within the limit.
  perform public.monitor_save_settings(s, '{"findings":[{"id":"f1","answer":"right"},{"id":"f2","answer":"partly"},{"id":"f3","answer":"wrong"},{"id":"f4","left":{"why":"later"}}],"work":[{"id":"own","state":"open","source":"person","owner":"team-b2","issue":"R1:stops"}]}');
  begin perform public.monitor_save_settings(s, '{"work":[{"id":"w3","state":"open","source":"person","owner":"Bo","issue":"R1:stops"}]}'); raise exception 'approved a repair with no cost'; exception when sqlstate '22023' then assert sqlerrm ~ 'give the cost' and sqlerrm ~ 'finding''s page', sqlerrm; end;
  begin perform public.monitor_save_settings(s, '{"work":[{"id":"w3","state":"open","source":"halberd","eur":"40"}]}'); raise exception 'a cost in words'; exception when sqlstate '22023' then null; end;
  begin perform public.monitor_save_settings(s, '{"work":[{"id":"w3","state":"open","source":"halberd","owner":"Bo","eur":501}]}'); raise exception 'a repair over the limit'; exception when insufficient_privilege then assert sqlerrm ~ 'over your limit', sqlerrm; end;
  perform public.monitor_save_settings(s, '{"work":[{"id":"w3","state":"open","source":"halberd","owner":"Bo","eur":400}]}');
  begin perform public.monitor_save_settings(s, '{"work":[{"id":"w3","state":"open","source":"halberd","owner":"Bo","eur":9000}]}'); raise exception 'the cost raised past the limit'; exception when insufficient_privilege then null; end;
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
  -- A technician may say a finding is real or partly real, add a plain to-do, mark a service done, and take a repair on
  -- (a task they give themselves). Not a problem, leaving it and approving for someone else need a manager.
  perform public.monitor_save_settings(s, '{"timezone":"Europe/Dublin","jobs":[{"id":"j1","name":"Brackets","qty":10,"start":"2026-12-01"}],"findings":[{"id":"f1","answer":"right"},{"id":"f2","answer":"partly"}],"work":[{"id":"p","state":"open","source":"person"},{"id":"v","state":"done","source":"person","issue":"R1:service"},{"id":"w1","state":"open","source":"person","owner":" Team-B3 ","issue":"R1:Safety stops"},{"id":"w2","state":"open","source":"halberd","owner":"team-b3"}]}');
  begin perform public.monitor_save_settings(s, '{"findings":[{"id":"f1","answer":"wrong"}]}'); raise exception 'technician said not a problem'; exception when insufficient_privilege then assert sqlerrm ~ 'owner or a manager', sqlerrm; end;
  begin perform public.monitor_save_settings(s, '{"findings":[{"id":"f1","answer":"right","left":{"why":"later"}}]}'); raise exception 'technician left it'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_settings(s, '{"work":[{"id":"w4","state":"open","source":"person","issue":"R1:Safety stops"}]}'); raise exception 'technician approved a repair for nobody named'; exception when insufficient_privilege then assert sqlerrm ~ 'yourself', sqlerrm; end;
  begin perform public.monitor_save_settings(s, '{"work":[{"id":"w4","state":"open","source":"halberd","owner":"Bo","eur":1}]}'); raise exception 'technician approved for another'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_settings(s, '{"work":[{"id":"w1","state":"open","source":"person","owner":"Bo","issue":"R1:Safety stops"}]}'); raise exception 'technician passed it to another'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_record(s, 'approval', 't1', '{"answer":"yes","eur":1}'); raise exception 'technician approved'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_record(s, 'approval', 't2', '{"answer":"no"}'); raise exception 'technician refused'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_create_api_key(s, 'from the technician', 'write'); raise exception 'technician made a key'; exception when insufficient_privilege then null; end;
  assert (select count(*) from public.monitor_list_records(s, array['approval'])) = 3, 'reads the decisions';
end $$;
-- For someone who may not approve, the findings and work lists are compared entry by entry, so a shape nobody thought
-- of is refused too. The starting point is what an owner saved: a problem marked not one, and a task approved for Bo.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
create temp table t_base (j jsonb);
grant all on t_base to authenticated;
do $$ declare s uuid := (select site from t_team); begin
  insert into t_base values ('{"timezone":"Europe/Dublin","jobs":[{"id":"j1","name":"Brackets","qty":10,"start":"2026-12-01"}],
    "findings":[{"id":"R1:stops:20261201","robot":"R1","check":"Safety stops","from":1,"answer":"wrong","cause":"test cell","by":"team-b1","at":2,"snap":{"state":"new"}},
                {"id":"R2:grip:20261202","robot":"R2","check":"Grip time","from":3,"snap":{"state":"new"}}],
    "work":[{"id":"bo","title":"Re-teach","state":"open","source":"person","owner":"Bo","by":"team-b1","at":5,"issue":"R2:Grip time"}]}');
  perform public.monitor_save_settings(s, (select j from t_base));
end $$;
create or replace function pg_temp.refused(s uuid, j jsonb, what text) returns void language plpgsql as $$
begin
  perform public.monitor_save_settings(s, j);
  raise exception 'allowed: %', what;
exception when insufficient_privilege or sqlstate '22023' then null;
end $$;
-- One entry of a list changed (or, at the end of the list, added).
create or replace function pg_temp.put(j jsonb, list text, at int, v jsonb) returns jsonb language sql as $$
  select jsonb_set(j, array[list, at::text], coalesce(j #> array[list, at::text], '{}') || v)
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
do $$ declare s uuid := (select site from t_team); b jsonb := (select j from t_base); j jsonb; begin
  -- 1. "left" in any shape is leaving it.
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 1, '{"left":true}'), 'left: true');
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 1, '{"left":"later"}'), 'left: a string');
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 1, '{"left":[1]}'), 'left: a list');
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 1, '{"left":0}'), 'left: nought');
  -- 2. An old "not a problem" pointed at another problem.
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 0, '{"robot":"R9"}'), 'another robot');
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 0, '{"check":"Grip time"}'), 'another check');
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 0, '{"from":99}'), 'another day');
  perform pg_temp.refused(s, jsonb_set(b, '{findings,2}', (b #> '{findings,0}') || '{"id":"copy","robot":"R9"}'), 'a copy of it');
  -- 3. A task saved as already done for someone else, and a changed approver.
  perform pg_temp.refused(s, pg_temp.put(b, 'work', 1, '{"id":"d","state":"done","source":"person","owner":"Bob","by":"mick","at":1,"closedAt":2,"issue":"R2:Grip time"}'), 'done for Bob by mick');
  perform pg_temp.refused(s, pg_temp.put(b, 'work', 1, '{"id":"d","state":"odd","source":"person","owner":"Bob","issue":"R2:Grip time"}'), 'some other state');
  perform pg_temp.refused(s, pg_temp.put(b, 'work', 1, '{"id":"d","state":"open","source":"person","owner":"team-b3","by":"mick","issue":"R2:Grip time"}'), 'own task, approved by mick');
  perform pg_temp.refused(s, pg_temp.put(b, 'work', 0, '{"by":"mick"}'), 'changed approver');
  perform pg_temp.refused(s, pg_temp.put(b, 'work', 0, '{"issue":"R9:Grip time"}'), 'task pointed elsewhere');
  perform pg_temp.refused(s, pg_temp.put(b, 'work', 0, '{"title":"Something else"}'), 'task reworded');
  perform pg_temp.refused(s, pg_temp.put(b, 'work', 0, '{"state":"done","closedBy":"mick","closedAt":9}'), 'closed in another name');
  perform pg_temp.refused(s, jsonb_set(b, '{work,1}', b #> '{work,0}'), 'the same id twice');
  perform pg_temp.refused(s, pg_temp.put(b, 'work', 1, '{"state":"done","source":"person","issue":"R2:Grip time"}'), 'no id');
  perform pg_temp.refused(s, b || '{"work":{"a":1}}', 'work that is not a list');
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 1, '{"answer":"yes"}'), 'another word for right');
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 1, '{"answer":"right","by":"mick","at":7}'), 'answered in another name');
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 1, '{"snap":{"state":"left"}}'), 'left, in the kept copy');
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 1, '{"snap":{"approved":{"by":"mick","at":1,"owner":"Bob"}}}'), 'approved, in the kept copy');

  -- What a technician may do goes through: say it is real or partly, with the kept copy refreshed on the others;
  j := pg_temp.put(pg_temp.put(b, 'findings', 1, '{"answer":"partly","cause":"the jaw","by":"team-b3","at":7,"snap":{"state":"new","approved":{"by":"team-b1","at":5,"owner":"Bo"}}}'),
    'findings', 0, '{"snap":{"state":"wrong"}}');
  perform public.monitor_save_settings(s, j);
  j := pg_temp.put(j, 'findings', 1, '{"answer":"right"}');
  perform public.monitor_save_settings(s, j);
  -- take a task on for themselves, mark it done, undo that;
  j := pg_temp.put(j, 'work', 1, '{"id":"me","title":"Look","state":"open","source":"person","owner":"team-b3","by":"team-b3","at":8,"issue":"R1:Safety stops"}');
  perform public.monitor_save_settings(s, j);
  perform public.monitor_save_settings(s, pg_temp.put(j, 'work', 1, '{"state":"done","closedBy":"team-b3","closedAt":9}'));
  perform public.monitor_save_settings(s, j);
  -- mark an approved task done and undo it, and claim one for themselves.
  perform public.monitor_save_settings(s, pg_temp.put(j, 'work', 0, '{"state":"done","closedBy":"team-b3","closedAt":9}'));
  perform public.monitor_save_settings(s, j);
  -- Taking the task back, and the answer with it, as Undo does.
  perform public.monitor_save_settings(s, jsonb_set(j, '{work}', jsonb_build_array(j #> '{work,0}')));
  perform public.monitor_save_settings(s, b);
  perform public.monitor_save_settings(s, pg_temp.put(b, 'work', 0, '{"owner":"team-b3"}'));
  begin perform public.monitor_save_settings(s, b); raise exception 'passed it on'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ begin perform public.monitor_save_settings((select site from t_team), (select j from t_base)); end $$;
-- A limited manager is held to the same for approvals: route 3, and the kept copy.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ declare s uuid := (select site from t_team); b jsonb := (select j from t_base); begin
  perform pg_temp.refused(s, pg_temp.put(b, 'work', 1, '{"id":"d","state":"done","source":"person","owner":"Bob","by":"mick","at":1,"closedAt":2,"issue":"R2:Grip time"}'), 'manager: done for Bob by mick');
  perform pg_temp.refused(s, pg_temp.put(b, 'work', 1, '{"id":"d","state":"done","source":"person","owner":"Bob","by":"team-b2","at":1,"closedAt":2,"issue":"R2:Grip time"}'), 'manager: done with no cost');
  perform pg_temp.refused(s, pg_temp.put(b, 'work', 1, '{"id":"d","state":"open","source":"person","owner":"Bob","by":"mick","eur":1,"issue":"R2:Grip time"}'), 'manager: in another name');
  perform pg_temp.refused(s, pg_temp.put(b, 'findings', 1, '{"snap":{"approved":{"by":"mick","at":1,"owner":"Bob"}}}'), 'manager: kept copy');
  perform public.monitor_save_settings(s, pg_temp.put(b, 'work', 1, '{"id":"d","state":"done","source":"person","owner":"Bob","by":"team-b2","at":1,"closedAt":2,"closedBy":"team-b2","eur":500,"issue":"R2:Grip time"}'));
  perform public.monitor_save_settings(s, pg_temp.put(b, 'findings', 1, '{"left":{"why":"later","by":"team-b2","at":3}}'));
  perform public.monitor_save_settings(s, b);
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
  begin perform public.monitor_add_machines(s, '[{"name":"X"}]'); raise exception 'viewer added a machine'; exception when insufficient_privilege then null; end;
  assert public.monitor_list_machines(s) = '[]', 'a viewer reads the register';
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
  perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b2', 'manager');
  assert (select m.approve_limit is null from public.monitor_list_members(s) m where m.name = 'team-b2'), 'a manager with no limit';
  perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000b2', 'manager', 1000);
  perform public.monitor_save_record(s, 'approval', 'o1', '{"answer":"yes","eur":999999}');
  e := public.monitor_export_site(s);
  assert jsonb_array_length(e -> 'plans') = 1 and jsonb_array_length(e -> 'reservations') = 2, 'the plan and its promises are in the export';
  assert jsonb_array_length(e -> 'step_reports') = 1, 'and what was reported at its steps';
  assert jsonb_array_length(e -> 'quotes' -> 0 -> 'versions') = 1, 'a quote and its versions are in the export';
  assert e #>> '{drawings,0,revisions,0,state}' = 'approved', 'and a drawing with its revisions';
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
  insert into public.monitor_alerts (site_id, key, subject, sent_to) values (s, 'k1', 'Stopped', 1);
  assert (select count(*) from public.monitor_records where site_id = s and id = 'bar') = 1, 'the work stays';
  assert (select count(*) from public.monitor_site_members where site_id = s) = 2, 'two left';
end $$;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ declare s uuid := (select site from t_team); seen jsonb; begin
  perform public.monitor_add_machines(s, '[{"name":"Mill"}]');
  seen := public.monitor_delete_preview(s);
  assert (seen->>'machines')::int = 1 and jsonb_array_length(public.monitor_export_site(s)->'machines') = 1 and jsonb_array_length(public.monitor_export_site(s)->'machine_log') = 1, 'the register is taken along';
  seen := public.monitor_delete_preview(s);
  assert (seen->>'people')::int = 2 and (seen->>'records')::int >= 4, seen::text;
  -- Everything that would go is counted: emails sent, private links, codes and the records' history too.
  assert (seen->>'alerts')::int = 1 and (seen->>'share_links')::int = 3 and (seen->>'invites')::int = 4 and (seen->>'record_history')::int >= 4, seen::text;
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
-- A full activity log never stops a role change, a removal, an invite or an export, and each is still recorded. An
-- owner with a co-owner may step down, to viewer too.
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000' || x)::uuid, 'team-' || x || '@example.test' from unnest(array['d1','d2','d3']) x on conflict do nothing;
create temp table t_full (site uuid, code text);
grant all on t_full to authenticated;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
do $$ declare s uuid; begin
  s := (public.monitor_create_my_site('Full log site')->>'id')::uuid;
  insert into t_full values (s, public.monitor_create_invite(s, 'technician')->>'code'), (s, public.monitor_create_invite(s, 'manager')->>'code');
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
do $$ begin perform public.monitor_redeem_invite((select code from t_full limit 1)); end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', false);
do $$ begin perform public.monitor_redeem_invite((select code from t_full offset 1 limit 1)); end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
do $$ declare s uuid := (select site from t_full limit 1); full_up boolean := false; begin
  for i in 1..40 loop
    begin perform public.monitor_log_activity(s, 'noise'); exception when others then full_up := true; exit; end;
  end loop;
  assert full_up, 'the log takes no more from a member this minute';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
do $$ declare s uuid := (select site from t_full limit 1); begin
  perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000d2', 'viewer');
  perform public.monitor_create_invite(s, 'viewer');
  perform public.monitor_export_site(s);
  perform public.monitor_remove_member(s, '00000000-0000-0000-0000-0000000000d2');
  perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000d3', 'owner');
  perform public.monitor_set_role(s, '00000000-0000-0000-0000-0000000000d1', 'viewer');
  assert (select m.role from public.monitor_list_members(s) m where m.you) = 'viewer', 'stepped down';
  perform public.monitor_remove_member(s, '00000000-0000-0000-0000-0000000000d1');
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false);
do $$ declare s uuid := (select site from t_full limit 1); r text; begin
  select string_agg(a.what, '; ' order by a.id) into r from public.monitor_activity a where a.site_id = s and a.what <> 'noise';
  assert r ~ 'role to viewer; Made an invite code for a viewer; Exported the site''s data; Removed a member; Changed a member''s role to owner; Changed a member''s role to viewer; Left the site$', r;
  delete from public.monitor_sites where id = s;
end $$;
select 'team.sql: all tests passed' as result;
