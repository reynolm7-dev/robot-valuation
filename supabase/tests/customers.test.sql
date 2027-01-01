-- Tests for customers.sql. The rules are put to the demo and the database together in customers-same.mjs; here: who may, what the log
-- keeps of a contact, the history, orders sent before this was run, and that a site can still be removed.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256) values ('Customers', repeat('6', 64));
create temp table t_cust as select id as site from public.monitor_sites where name = 'Customers'; grant all on t_cust to authenticated, anon;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'cust1@example.com'), ('00000000-0000-0000-0000-0000000000f2', 'cust2@example.com') on conflict do nothing;
insert into public.monitor_site_members (site_id, user_id, role) select site, '00000000-0000-0000-0000-0000000000f2', 'owner' from t_cust;
insert into public.monitor_site_members (site_id, user_id, role) select site, '00000000-0000-0000-0000-0000000000f1', 'technician' from t_cust;
-- An order sent before the file was run is kept by running it, once; an odd list stops nothing.
alter table public.monitor_sites disable trigger monitor_keep_sent;
update public.monitor_sites set settings = '{"jobs":[{"id":"old","name":"Old","customer":"Byrne","qty":5,"due":"2026-01-02","sent":{"at":5,"by":"Ann"}},{"id":"odd","sent":true},{"id":"b d","sent":{"at":5}}]}' where id = (select site from t_cust);
alter table public.monitor_sites enable trigger monitor_keep_sent;
\i ../customers.sql
set client_min_messages = warning;
do $$ declare s uuid := (select site from t_cust); begin
  assert (select count(*) from public.monitor_records where site_id = s and kind = 'sent') = 1, 'the old one is kept once';
  assert (select body ->> 'customer' from public.monitor_records where site_id = s and kind = 'sent') = 'Byrne';
end $$;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
do $$ declare s uuid := (select site from t_cust); begin
  perform public.monitor_save_record(s, 'customer', 'c', '{"name":"Byrne","names":["Byrne"],"extra":1}');
  perform public.monitor_save_record(s, 'customer', 'c', '{"name":"Byrne","names":["Byrne"],"terms":"30 days","joined":null}', 1);
  assert (select count(*) = 2 and bool_and(not h.body ? 'extra') from public.monitor_customer_history(s, array['c', 'other']) h), 'its history has both versions';
  perform public.monitor_save_record(s, 'contact', 'p', '{"customer":"c","name":"Pat Private","email":"pat@example.com"}');
  perform public.monitor_save_record(s, 'contact', 'p', '{"customer":"c","name":"Pat Private","phone":"01 234"}', 1);
  perform public.monitor_remove_record(s, 'contact', 'p', 2);
  perform public.monitor_save_settings(s, '{"jobs":"none"}'); perform public.monitor_save_settings(s, '{"jobs":[{"id":"odd","sent":{"at":"x"}},{"sent":{"at":5}}]}');
  assert (select count(*) from public.monitor_list_records(s, array['sent'])) = 1, 'dropped from the list, the order stays kept';
end $$;
reset role;
do $$ declare s uuid := (select site from t_cust); begin
  assert (select count(*) = 3 and bool_and(l.who <> '') from public.monitor_record_log l where l.site_id = s and l.kind = 'contact'), 'the log says who and when';
  assert not exists (select 1 from public.monitor_record_log l where l.site_id = s and l.body::text ~* 'pat|234'), 'and nothing of the person';
  update public.monitor_site_members set role = 'viewer' where site_id = s and user_id = '00000000-0000-0000-0000-0000000000f1';
end $$;
set role authenticated;
do $$ declare s uuid := (select site from t_cust); begin
  assert (select count(*) from public.monitor_list_records(s, array['customer'])) = 1, 'a viewer reads';
  begin perform public.monitor_save_record(s, 'customer', 'd', '{"name":"New","names":["New"]}'); raise exception 'viewer saved'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
  begin perform public.monitor_customer_history(s, array['c']); raise exception 'stranger read'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_list_records(s, array['contact']); raise exception 'stranger read'; exception when insufficient_privilege then null; end;
end $$;
set role anon;
do $$ begin begin perform public.monitor_customer_history((select site from t_cust), array['c']); raise exception 'read unsigned'; exception when insufficient_privilege then null; end; end $$;
reset role;
delete from public.monitor_sites where id = (select site from t_cust);
do $$ begin assert not exists (select 1 from public.monitor_records where kind in ('sent', 'customer') and site_id = (select site from t_cust)); end $$;
select 'customers.sql: all tests passed';
