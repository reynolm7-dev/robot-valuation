-- The agreed price stays in the quote (quotes.sql), once the roles are on: no member finds it in the settings, whoever wrote the list, and
-- undo-price.sql puts things back as they were.
\set ON_ERROR_STOP on
set client_min_messages = warning;
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000' || x)::uuid, 'price-' || x || '@example.test' from unnest(array['e1','e2','e3','e4']) x on conflict do nothing;
insert into public.monitor_sites (id, name, token_sha256) values ('00000000-0000-0000-0000-00000000d00c', 'Priced', repeat('dc', 32));
insert into public.monitor_site_members (site_id, user_id, role) values ('00000000-0000-0000-0000-00000000d00c', '00000000-0000-0000-0000-0000000000e1', 'owner'), ('00000000-0000-0000-0000-00000000d00c', '00000000-0000-0000-0000-0000000000e2', 'manager'),
  ('00000000-0000-0000-0000-00000000d00c', '00000000-0000-0000-0000-0000000000e3', 'technician'), ('00000000-0000-0000-0000-00000000d00c', '00000000-0000-0000-0000-0000000000e4', 'viewer');
create function pg_temp.jobs() returns jsonb language sql as $$ select settings -> 'jobs' from public.monitor_sites where id = '00000000-0000-0000-0000-00000000d00c' $$;
create function pg_temp.body() returns jsonb language sql as $$ select '{"customer":"Acme","name":"Bracket","qty":10,"drawing":"A rev 1","delivery":"2999-02-01","valid":"2999-01-01","each":51234,"lines":[
  {"kind":"material","cents":100,"basis":"estimated","source":"x","date":"2026-12-31","drawing":"A rev 1"},{"kind":"machine","cents":100,"basis":"estimated","source":"x","date":"2026-12-31","drawing":"A rev 1"},{"kind":"labour","cents":100,"basis":"estimated","source":"x","date":"2026-12-31","drawing":"A rev 1"}]}'::jsonb $$;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e2', false) \g /dev/null
do $$ declare s uuid := '00000000-0000-0000-0000-00000000d00c'; r jsonb; begin
  perform public.monitor_save_quote(s, 'q', 0, pg_temp.body());
  perform public.monitor_move_quote(s, 'q', 1, 'awaiting'); perform public.monitor_move_quote(s, 'q', 1, 'approved'); perform public.monitor_move_quote(s, 'q', 1, 'sent');
  r := public.monitor_accept_quote(s, 'q', 1, 'r', '2027-01-04'); assert r = public.monitor_accept_quote(s, 'q', 1, 'r', '2027-01-04'), 'accepted twice is accepted once';
  assert jsonb_array_length(pg_temp.jobs()) = 1 and pg_temp.jobs() -> 0 -> 'quote' = '{"id":"q","number":1,"version":1,"drawing":"A rev 1"}', 'the order names its quote and not its price: ' || pg_temp.jobs()::text;
  assert public.monitor_list_quotes(s) -> 0 -> 'versions' -> 0 -> 'body' ->> 'each' = '51234', 'a manager reads it in the quote';
end $$;
-- An older page, still open, saves its whole list with the price on it: everything else in it is kept.
do $$ declare s uuid := '00000000-0000-0000-0000-00000000d00c'; l jsonb := '[{"id":"q1","name":"Bracket","qty":10,"quote":{"id":"q","number":1,"version":1,"each":51234}},{"id":"b","name":"B","each":7},"odd",null,{"id":"c","quote":"each"}]'; begin
  perform public.monitor_save_settings(s, jsonb_build_object('eurPerPart', 3, 'jobs', l));
  assert pg_temp.jobs() = l #- '{0,quote,each}', 'only the price goes: ' || pg_temp.jobs()::text;
  perform public.monitor_save_settings(s, '{"jobs":{"quote":1}}'); assert pg_temp.jobs() = '{"quote":1}', 'a list that is none is left alone';
  perform public.monitor_save_settings(s, '{}'); assert pg_temp.jobs() is null, 'no list is none';
  perform public.monitor_save_settings(s, '{"jobs":[]}'); assert pg_temp.jobs() = '[]', 'an empty list stays empty';
  perform public.monitor_save_settings(s, jsonb_build_object('jobs', l));
end $$;
do $$ declare who text; s uuid := '00000000-0000-0000-0000-00000000d00c'; begin
  foreach who in array array['e3', 'e4'] loop
    perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || who, false);
    assert (select settings::text !~ '51234' and settings::text ~ 'Bracket' from public.monitor_sites where id = s), who || ' finds no price in the settings';
    begin perform public.monitor_list_quotes(s); raise exception '% read the quotes', who; exception when insufficient_privilege then null; end;
    begin perform public.monitor_list_quotes(s, 'q'); raise exception '% read a quote', who; exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false) \g /dev/null
insert into public.monitor_sites (name, token_sha256, settings) values ('Priced new', repeat('dd', 32), '{"jobs":[{"id":"x","quote":{"id":"q","each":51234}}]}');
do $$ begin assert (select settings::text !~ '51234' from public.monitor_sites where name = 'Priced new'), 'nor on a site made with one'; end $$;
-- The way back: run twice, the price is on the order again, and a quote accepted then puts it there.
\ir ../undo-price.sql
\ir ../undo-price.sql
do $$ begin assert pg_temp.jobs() -> 0 -> 'quote' ->> 'each' = '51234' and jsonb_array_length(pg_temp.jobs()) = 5, 'the price is back: ' || pg_temp.jobs()::text; end $$;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false) \g /dev/null
do $$ declare s uuid := '00000000-0000-0000-0000-00000000d00c'; begin
  perform public.monitor_save_settings(s, '{"jobs":[]}'); perform public.monitor_save_quote(s, 'p', 0, pg_temp.body());
  perform public.monitor_move_quote(s, 'p', 1, 'awaiting'); perform public.monitor_move_quote(s, 'p', 1, 'approved'); perform public.monitor_move_quote(s, 'p', 1, 'sent'); perform public.monitor_accept_quote(s, 'p', 1, 'r', '2027-01-04');
  assert pg_temp.jobs() -> 0 -> 'quote' ->> 'each' = '51234', 'as before';
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false) \g /dev/null
-- And forward again: what was saved with a price in between is cleaned.
\ir ../quotes.sql
do $$ begin
  assert pg_temp.jobs()::text !~ '51234' and pg_temp.jobs() -> 0 ->> 'name' = 'Bracket', 'run again, it takes the prices off';
  assert (select count(*) from pg_trigger where tgname = 'monitor_no_price' and tgenabled = 'O') = 1;
end $$;
delete from public.monitor_sites where name in ('Priced', 'Priced new');
select 'quotes.sql, the agreed price: all tests passed';
