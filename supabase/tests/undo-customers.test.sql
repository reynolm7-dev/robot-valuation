-- The way back from customers.sql: every record stays, an older site can go on saving, a person stays out of the history, and it can be run again.
\set ON_ERROR_STOP on
set client_min_messages = warning;
insert into public.monitor_sites (id, name, token_sha256) values ('00000000-0000-0000-0000-00000000d00b', 'Back again', repeat('db', 32));
insert into public.monitor_site_members (site_id, user_id, role) values ('00000000-0000-0000-0000-00000000d00b', '00000000-0000-0000-0000-0000000000a1', 'owner');
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
do $$ declare s uuid := '00000000-0000-0000-0000-00000000d00b'; begin
  perform public.monitor_save_record(s, 'customer', 'c', '{"name":"Byrne","names":["Byrne"]}');
  perform public.monitor_save_settings(s, '{"jobs":[{"id":"o1","name":"One","sent":{"at":5}}]}');
end $$;
reset role;
create temp table was as select * from public.monitor_records where site_id = '00000000-0000-0000-0000-00000000d00b';
do $$ begin assert (select count(*) from was) = 2; end $$;
\ir ../undo-customers.sql
\ir ../undo-customers.sql
do $$ begin
  assert not exists ((table was) except (select * from public.monitor_records)), 'every record stays as it was';
  assert not exists (select 1 from pg_proc where proname in ('monitor_keep_sent', 'monitor_guard_customers', 'monitor_customer_name_ok', 'monitor_sent_record', 'monitor_customer_history')), 'its functions are gone';
end $$;
set role authenticated;
do $$ declare s uuid := '00000000-0000-0000-0000-00000000d00b'; begin
  perform public.monitor_save_settings(s, '{"jobs":[{"id":"o1","name":"One","sent":{"at":5}},{"id":"o2","name":"Two","sent":{"at":6}}]}');
  perform public.monitor_save_record(s, 'contact', 'p', '{"customer":"c","name":"Pat Private"}');
end $$;
reset role;
do $$ declare s uuid := '00000000-0000-0000-0000-00000000d00b'; begin
  assert (select count(*) from public.monitor_records where site_id = s and kind = 'sent') = 1, 'an order is no longer copied';
  assert not exists (select 1 from public.monitor_record_log where site_id = s and body::text ~* 'pat'), 'and a person is still not in the history';
end $$;
\ir ../customers.sql
do $$ declare s uuid := '00000000-0000-0000-0000-00000000d00b'; begin
  assert (select count(*) from public.monitor_records where site_id = s and kind = 'sent') = 2, 'run again, it copies what was sent in between';
  assert (select count(*) from pg_trigger where tgname in ('monitor_keep_sent', 'monitor_guard_customers_kept', 'monitor_guard_customers_removed') and tgenabled = 'O') = 3;
end $$;
delete from public.monitor_sites where id = '00000000-0000-0000-0000-00000000d00b';
select 'undo-customers.sql: all tests passed';
