-- The way back from buying.sql: every record stays, an older site can go on saving, and it can be run again.
\set ON_ERROR_STOP on
set client_min_messages = warning;
insert into public.monitor_sites (id, name, token_sha256) values ('00000000-0000-0000-0000-00000000d00e', 'Buying, back', repeat('de', 32));
insert into public.monitor_site_members (site_id, user_id, role) values ('00000000-0000-0000-0000-00000000d00e', '00000000-0000-0000-0000-0000000000a1', 'owner');
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
select public.monitor_save_record('00000000-0000-0000-0000-00000000d00e', 'supplier', 's', '{"name":"A","state":"stopped","why":"x"}') \g /dev/null
reset role;
create temp table was_buying as select * from public.monitor_records where site_id = '00000000-0000-0000-0000-00000000d00e';
\ir ../undo-buying.sql
\ir ../undo-buying.sql
do $$ begin
  assert not exists ((table was_buying) except (select * from public.monitor_records)) and (select count(*) from was_buying) = 1, 'every record stays as it was';
  assert not exists (select 1 from pg_proc where proname like 'monitor\_buy\_%' or proname like 'monitor\_goods%' or proname in ('monitor_guard_buying', 'monitor_keep_supplier', 'monitor_keep_purchase', 'monitor_offer_no', 'monitor_supplier_no')), 'its functions are gone';
end $$;
set role authenticated;
select public.monitor_save_record('00000000-0000-0000-0000-00000000d00e', 'stock-move', 'm', '{"item":"bar","qty":5,"why":"received"}') \g /dev/null
reset role;
\ir ../buying.sql
do $$ begin assert (select count(*) from pg_trigger where tgname in ('monitor_guard_buying', 'monitor_guard_buying_gone') and tgenabled = 'O') = 2; end $$;
delete from public.monitor_sites where id = '00000000-0000-0000-0000-00000000d00e';
select 'undo-buying.sql: all tests passed';
