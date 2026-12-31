-- Tests for quotes.sql: who may, what the tables keep, and that a refused acceptance keeps nothing. The rules themselves are put to the
-- demo and the database together in quote-same.mjs.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_quote (site uuid); grant all on t_quote to authenticated, anon;
insert into t_quote select id from public.monitor_sites where name = 'Self serve A';
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare s uuid := (select site from t_quote); r jsonb; b jsonb := '{"customer":"Acme","name":"Bracket","qty":10,"drawing":"A rev 1","delivery":"2999-02-01","valid":"2999-01-01","each":500,"lines":[
  {"kind":"material","cents":100,"basis":"estimated","source":"x","date":"2026-12-31","drawing":"A rev 1"},{"kind":"machine","cents":100,"basis":"estimated","source":"x","date":"2026-12-31","drawing":"A rev 1"},{"kind":"labour","cents":100,"basis":"estimated","source":"x","date":"2026-12-31","drawing":"A rev 1"}]}'; begin
  r := public.monitor_save_quote(s, 'q', 0, b); assert r ->> 'state' = 'costed', r::text;
  perform public.monitor_move_quote(s, 'q', 1, 'awaiting'); perform public.monitor_move_quote(s, 'q', 1, 'approved'); perform public.monitor_move_quote(s, 'q', 1, 'sent');
  begin perform count(*) from public.monitor_quotes; raise exception 'read the quotes'; exception when insufficient_privilege then null; end;
  begin update public.monitor_quote_versions set body = '{}'; raise exception 'changed a version'; exception when insufficient_privilege then null; end;
  begin insert into public.monitor_quote_events (site_id, quote, version, state, who) values (s, 'q', 1, 'approved', 'x'); raise exception 'wrote an approval'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_quote_clean('{}'); raise exception 'called clean'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ declare s uuid := (select site from t_quote); begin
  begin perform public.monitor_list_quotes(s); raise exception 'read by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_quote(s, 'q', 1, '{}'); raise exception 'saved by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_move_quote(s, 'q', 1, 'lost'); raise exception 'moved by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_accept_quote(s, 'q', 1, 'r', '2027-01-01'); raise exception 'accepted by a stranger'; exception when insufficient_privilege then null; end;
end $$;
reset role; set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin begin perform public.monitor_list_quotes((select site from t_quote)); raise exception 'read by nobody'; exception when insufficient_privilege then null; end; end $$;
reset role;
-- A full list of orders refuses the acceptance, and the quote stays sent.
create temp table t_kept as select settings from public.monitor_sites where id = (select site from t_quote);
update public.monitor_sites set settings = settings || jsonb_build_object('jobs', (select jsonb_agg(jsonb_build_object('id', 'f' || n)) from generate_series(1, 30) n)) where id = (select site from t_quote);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare s uuid := (select site from t_quote); begin
  begin perform public.monitor_accept_quote(s, 'q', 1, 'r', '2027-01-01'); raise exception 'a 31st order'; exception when sqlstate '54000' then null; end;
  assert (select state from public.monitor_quotes where site_id = s) = 'sent' and not exists (select 1 from public.monitor_quote_events where site_id = s and state = 'accepted'), 'nothing half accepted';
end $$;
select set_config('request.jwt.claim.sub', '', false);
update public.monitor_sites set settings = (select settings from t_kept) where id = (select site from t_quote);
\echo ' quotes.sql: all tests passed'
