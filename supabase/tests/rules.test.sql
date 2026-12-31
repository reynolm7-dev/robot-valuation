-- Tests for rules.sql. Each check raises an exception on failure; the last line prints the result.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
truncate public.monitor_uploads, public.monitor_alerts, net.calls; delete from public.monitor_sites;
delete from vault.decrypted_secrets;
insert into vault.decrypted_secrets values ('resend_api_key', 're_test'), ('alert_email', 'founder@assay.example'), ('hook_relay_url', 'https://relay.example/functions/v1/hook-relay');
select public.monitor_new_site('cell-7') is not null;
update public.monitor_sites set contact_email = 'maint@factory.example', settings = jsonb_build_object('timezone', 'UTC',
  'hooks', jsonb_build_object('chat', 'https://hooks.slack.com/services/T0/B0/x', 'workorder', 'https://hooks.zapier.com/hooks/catch/1/abc'),
  'rules', jsonb_build_array(
    jsonb_build_object('id', 'night001', 'name', 'Night stops', 'on', true, 'when', jsonb_build_object('type', 'check', 'check', 'Safety stops', 'level', 'act'),
      'if', jsonb_build_object('from', 22, 'to', 6), 'then', jsonb_build_array(jsonb_build_object('type', 'chat'), jsonb_build_object('type', 'todo'))),
    jsonb_build_object('id', 'joint001', 'name', 'Joints to work orders', 'on', true, 'when', jsonb_build_object('type', 'check', 'check', 'Joint current', 'level', 'watch'),
      'if', jsonb_build_object('robots', jsonb_build_array('111')), 'then', jsonb_build_array(jsonb_build_object('type', 'workorder'))),
    jsonb_build_object('id', 'off00001', 'name', 'Switched off', 'on', false, 'when', jsonb_build_object('type', 'check', 'check', 'Any check', 'level', 'watch'),
      'if', '{}'::jsonb, 'then', jsonb_build_array(jsonb_build_object('type', 'email'))),
    jsonb_build_object('id', 'todo0001', 'name', 'To-do only', 'on', true, 'when', jsonb_build_object('type', 'check', 'check', 'Any check', 'level', 'watch'),
      'if', '{}'::jsonb, 'then', jsonb_build_array(jsonb_build_object('type', 'todo')))))
 where name = 'cell-7';
create function pg_temp.up(p_serial text, p_from text, p_findings jsonb) returns void language sql as $$
  insert into public.monitor_uploads (site_id, kind, name, body, bytes)
  select id, 'summary', 's-' || p_serial || '-' || regexp_replace(p_from, '[^0-9]', '', 'g') || '.json', jsonb_build_object('robot', jsonb_build_object('model', 'UR10e', 'serial', p_serial),
    'periodFrom', p_from, 'findings', p_findings), 1 from public.monitor_sites where name = 'cell-7' $$;
-- Only the built-in alert (an email) would be sent for these: count the rule's posts on their own.
create function pg_temp.chats() returns bigint language sql as $$ select count(*) from net.calls where url like 'https://hooks.slack.com/%' and body::text like '%Rule \\"%' $$;
create function pg_temp.relays() returns bigint language sql as $$ select count(*) from public.monitor_hook_outbox where body ->> 'event' = 'rule' $$;

-- 1. Stops at Act now at 23:00 UTC: the night rule posts to chat once. A second hour the same night does not.
select pg_temp.up('222', '2027-01-12T23:00:00Z', '[{"check":"Safety stops","level":"act","detail":"5 stops"}]');
select pg_temp.up('222', '2027-01-12T23:30:00Z', '[{"check":"Safety stops","level":"act","detail":"6 stops"}]');
do $$ begin
  assert pg_temp.chats() = 1, 'night rule chat posts: ' || pg_temp.chats();
  assert (select count(*) from public.monitor_alerts where key like 'rule|night001|222|%') = 1, 'recorded once';
  assert (select subject from public.monitor_alerts where key like 'rule|night001|%') = 'Rule "Night stops": Safety stops at Act now, UR10e 222 (cell-7)', 'subject';
  assert (select count(*) from net.calls where url like 'https://hooks.zapier%') = 0, 'a chat rule never opens a work order';
end $$;

-- 2. The same at noon: outside the window, nothing from the rule.
select pg_temp.up('333', '2027-01-12T12:00:00Z', '[{"check":"Safety stops","level":"act","detail":"5 stops"}]');
do $$ begin assert pg_temp.chats() = 1, 'outside the window'; end $$;

-- 3. Joint current at Watch on robot 111 opens a work order through the relay; on robot 222 it does not.
select pg_temp.up('111', '2027-01-12T12:00:00Z', '[{"check":"Elbow joint current","level":"watch","detail":"+18%"}]');
select pg_temp.up('222', '2027-01-12T12:00:00Z', '[{"check":"Elbow joint current","level":"watch","detail":"+18%"}]');
do $$ declare b jsonb := (select body from public.monitor_hook_outbox where body ->> 'event' = 'rule' limit 1); begin
  assert pg_temp.relays() = 1, 'work orders: ' || pg_temp.relays();
  assert b ->> 'rule' = 'Joints to work orders' and b ->> 'priority' = 'medium' and b ->> 'robot' = 'UR10e 111', 'work order: ' || b::text;
  assert pg_temp.chats() = 1, 'a work-order rule never posts to chat';
end $$;

-- 3b. Once the register says robot 111 has a new controller, 555, the rule goes on following the robot. A name nobody linked is not it.
insert into public.monitor_machines (id, site_id, name, alias, who) select 'HM-22222222', id, 'Cell 1', '111', 'x' from public.monitor_sites where name = 'cell-7';
insert into public.monitor_machine_links (site_id, machine_id, source, name, from_at, to_at, who)
select id, 'HM-22222222', 'controller', v.n, v.f, v.t, 'x' from public.monitor_sites, (values ('111', null::timestamptz, timestamptz '2027-01-13 12:00Z'), ('555', timestamptz '2027-01-13 12:00Z', null)) v(n, f, t) where name = 'cell-7';
select pg_temp.up('555', '2027-01-13T11:00:00Z', '[{"check":"Elbow joint current","level":"watch","detail":"+18%"}]');
do $$ begin assert pg_temp.relays() = 1, 'followed it before the swap'; end $$;
select pg_temp.up('555', '2027-01-13T12:00:00Z', '[{"check":"Elbow joint current","level":"watch","detail":"+18%"}]');
do $$ declare b jsonb := (select body from public.monitor_hook_outbox where body ->> 'event' = 'rule' order by id desc limit 1); begin
  assert pg_temp.relays() = 2, 'lost the robot at its new controller';
  assert b ->> 'robot' = 'Cell 1' and b ->> 'serial' = '555', 'called by its name: ' || b::text;
end $$;
-- The same rule on the same day goes out once for one robot, whichever controller sent the hour.
select pg_temp.up('111', '2027-01-13T10:00:00Z', '[{"check":"Elbow joint current","level":"watch","detail":"+18%"}]');
do $$ begin assert pg_temp.relays() = 2, 'sent twice around the swap'; end $$;

-- 4. Switched-off rules and to-do-only rules send nothing; a broken rule list never loses an upload.
do $$ begin
  assert (select count(*) from public.monitor_alerts where key like 'rule|off00001|%' or key like 'rule|todo0001|%') = 0, 'off or app-only rules sent';
end $$;
update public.monitor_sites set settings = settings || '{"rules":[1,"x",{"id":"BAD ID","when":{"type":"check"}}]}' where name = 'cell-7';
select pg_temp.up('444', '2027-01-13T01:00:00Z', '[{"check":"Safety stops","level":"act","detail":"x"}]');
do $$ begin assert (select count(*) from public.monitor_uploads where body #>> '{robot,serial}' = '444') = 1, 'upload lost'; end $$;

-- 5. The Act now alert calls a robot by the name its site gave it, with model and serial number beside it in the text. A new name the
-- same day sends nothing twice.
create function pg_temp.mail() returns jsonb language sql as $$ select body from net.calls where body ? 'to' order by id desc limit 1 $$;
create function pg_temp.mails() returns bigint language sql as $$ select count(*) from net.calls where body ? 'to' $$;
create temp table t_n as select pg_temp.mails() as n;
select pg_temp.up('777', '2027-01-14T01:00:00Z', '[{"check":"Elbow joint current","level":"act","detail":"+31%"}]');
update public.monitor_sites set settings = settings || '{"robots":{"777":{"name":"  Press\n tending "}}}' where name = 'cell-7';
select pg_temp.up('777', '2027-01-14T02:00:00Z', '[{"check":"Elbow joint current","level":"act","detail":"already sent today"}]');
do $$ begin assert pg_temp.mails() = (select n + 1 from t_n), 'sent again after a new name'; end $$;
select pg_temp.up('777', '2027-01-14T03:00:00Z', '[{"check":"Wrist 2 joint current","level":"act","detail":"+31%"}]');
do $$ begin
  assert pg_temp.mail() ->> 'subject' = 'Act now: Wrist 2 joint current, Press tending (cell-7)', 'subject: ' || (pg_temp.mail() ->> 'subject');
  assert pg_temp.mail() ->> 'text' like 'Press tending (UR10e 777) at cell-7 needs action.%', 'body: ' || (pg_temp.mail() ->> 'text');
end $$;
-- Names or a time that make no sense never cost the alert.
update public.monitor_sites set settings = settings || '{"robots":7}' where name = 'cell-7';
insert into public.monitor_uploads (site_id, kind, name, body, bytes)
select id, 'summary', 's-odd.json', '{"robot":{"model":"UR5e","serial":"9"},"periodFrom":"soon","findings":[{"check":"Safety stops","level":"act","detail":"3"}]}', 1 from public.monitor_sites where name = 'cell-7';
do $$ begin assert pg_temp.mail() ->> 'subject' = 'Act now: Safety stops, UR5e 9 (cell-7)', 'alert lost: ' || (pg_temp.mail() ->> 'subject'); end $$;

-- 6. No one can call the trigger function.
do $$ begin
  assert not has_function_privilege('authenticated', 'public.monitor_rules_on_upload()', 'execute'), 'authenticated can run it';
  assert not has_function_privilege('anon', 'public.monitor_send_hooks(uuid, text, text, jsonb, text)', 'execute'), 'anon can send hooks';
end $$;
select 'rules tests passed';
