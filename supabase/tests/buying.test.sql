-- Tests for buying.sql. The rules are put to the demo and the database together in buying-same.mjs, and two people at the same moment in
-- buying-race.sh; here: who may, what each role is shown, all or nothing, and that a site can still be removed.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into public.monitor_sites (id, name, token_sha256, settings) values ('00000000-0000-0000-0000-00000000b0b0', 'Buying', repeat('6', 64), '{"timezone":"Europe/Dublin"}');
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000' || x)::uuid, x || '@buy.test' from unnest(array['81', '82', '83', '84', '85']) x;
insert into public.monitor_site_members (site_id, user_id, role, approve_limit) values ('00000000-0000-0000-0000-00000000b0b0', '00000000-0000-0000-0000-000000000081', 'owner', null), ('00000000-0000-0000-0000-00000000b0b0', '00000000-0000-0000-0000-000000000082', 'manager', 300),
  ('00000000-0000-0000-0000-00000000b0b0', '00000000-0000-0000-0000-000000000083', 'technician', null), ('00000000-0000-0000-0000-00000000b0b0', '00000000-0000-0000-0000-000000000084', 'viewer', null);
create function pg_temp.no(p text, p_like text, p_state text default '22023') returns void language plpgsql as $$
begin execute p; raise exception 'allowed: %', p using errcode = 'XX001';
exception when sqlstate 'XX001' then raise; when others then assert sqlerrm like p_like and sqlstate = p_state, format('%s [%s] for %s', sqlerrm, sqlstate, p); end $$;
create function pg_temp.today(n int default 0) returns text language sql as $$ select to_char((now() at time zone 'Europe/Dublin')::date + n, 'YYYY-MM-DD') $$;
set role authenticated;

-- The owner approves a supplier, types in a quote, and a request is chosen from it.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000081', false);
do $$ declare s uuid := '00000000-0000-0000-0000-00000000b0b0'; r jsonb; begin
  perform public.monitor_save_record(s, 'item', 'bar', '{"name":"Bar","unit":"pc","cost":2,"costBasis":"list"}');
  perform public.monitor_save_record(s, 'stock-move', 'm0', '{"item":"bar","qty":0,"why":"count","seq":1}');
  perform public.monitor_save_record(s, 'supplier', 'a', jsonb_build_object('name', 'Alpha', 'state', 'approved', 'why', 'Good', 'evidence', 'Seen', 'until', pg_temp.today(90)));
  perform public.monitor_save_record(s, 'offer', 'o', jsonb_build_object('item', 'bar', 'supplier', 'Alpha', 'each', 2, 'delivery', 0, 'cur', 'EUR', 'got', pg_temp.today()));
  perform public.monitor_save_record(s, 'purchase', 'p', '{"item":"bar","name":"Bar","unit":"pc","qty":100,"cost":2,"supplier":"Alpha","state":"draft","offer":{"id":"o"},"chose":{"why":"Near","cheapest":150}}');
  perform public.monitor_save_record(s, 'purchase', 'q', '{"item":"bar","name":"Bar","unit":"pc","qty":100,"cost":2,"supplier":"Alpha","state":"draft"}');
end $$;
-- A technician sees neither quotes nor what was chosen from, can't approve, and places, receives and checks what was approved.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000083', false);
do $$ declare s uuid := '00000000-0000-0000-0000-00000000b0b0'; b jsonb; begin
  assert not exists (select 1 from public.monitor_list_records(s, array['offer'])), 'a technician was shown quotes';
  select body into b from public.monitor_list_records(s, array['purchase']) where id = 'p'; assert not b ?| array['offer', 'chose'] and b -> 'cost' = '2', b::text;
  perform pg_temp.no(format('select public.monitor_save_record(%L, ''offer'', ''x'', %L)', s, jsonb_build_object('supplier', 'A', 'each', 1, 'cur', 'EUR', 'got', pg_temp.today())), 'only an owner or a manager%', '42501');
  perform pg_temp.no(format('select public.monitor_remove_record(%L, ''offer'', ''o'', 1)', s), 'only an owner or a manager%', '42501');
  perform pg_temp.no(format('select public.monitor_save_record(%L, ''purchase'', ''p'', %L, 1)', s, b || '{"state":"approved"}'), 'only an owner or a manager can do that', '42501');
  perform pg_temp.no(format('select public.monitor_save_record(%L, ''supplier'', ''a'', %L, 1)', s, '{"name":"Alpha","state":"stopped","why":"x"}'), 'only an owner or a manager can do that', '42501');
  perform public.monitor_save_record(s, 'supplier', 'n', '{"name":"New Co"}');
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000082', false);
do $$ declare s uuid := '00000000-0000-0000-0000-00000000b0b0'; b jsonb; begin
  select body into b from public.monitor_list_records(s, array['purchase']) where id = 'p'; assert b -> 'chose' ->> 'why' = 'Near', 'a manager sees the choice';
  perform public.monitor_save_record(s, 'purchase', 'p', b || '{"state":"approved"}', 1);
  select body into b from public.monitor_list_records(s, array['purchase']) where id = 'p';
  -- A manager's limit holds for a change too, and for the delivery in it.
  perform pg_temp.no(format('select public.monitor_save_record(%L, ''purchase'', ''p'', %L, 2)', s, b || '{"qty":151,"changed":"More"}'), 'this is over your limit%', '42501');
  perform pg_temp.no(format('select public.monitor_save_record(%L, ''purchase'', ''p'', %L, 2)', s, b || '{"delivery":101,"changed":"More"}'), 'this is over your limit%', '42501');
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000083', false);
do $$ declare s uuid := '00000000-0000-0000-0000-00000000b0b0'; b jsonb; r jsonb; begin
  select body into b from public.monitor_list_records(s, array['purchase']) where id = 'p';
  perform pg_temp.no(format('select public.monitor_save_record(%L, ''purchase'', ''p'', %L, 2)', s, b || '{"supplier":"New Co","changed":"x"}'), 'New Co is not an approved supplier');
  perform pg_temp.no(format('select public.monitor_save_record(%L, ''purchase'', ''p'', %L, 2)', s, b || '{"qty":5,"changed":"x"}'), 'only an owner or a manager can do that', '42501');
  perform public.monitor_save_record(s, 'purchase', 'p', b || '{"state":"ordered"}', 2);
  r := public.monitor_goods(s, jsonb_build_object('do', 'arrive', 'id', 'r', 'purchase', 'p', 'qty', 100, 'on', pg_temp.today())); assert jsonb_array_length(r) = 2 and not r::text like '%cheapest%', r::text;
  r := public.monitor_goods(s, '{"do":"check","id":"r","good":90,"saw":"Counted","why":"Bent","paid":1.9}'); assert jsonb_array_length(r) = 4, r::text;
  perform pg_temp.no(format('select public.monitor_goods(%L, %L)', s, '{"do":"settle","id":"r","what":"accept","why":"Fine"}'), 'only an owner or a manager accepts%', '42501');
  assert (select body ->> 'cost' from public.monitor_list_records(s, array['item'])) = '1.9';
  -- By hand, past the page.
  perform pg_temp.no(format('select public.monitor_save_record(%L, ''receipt'', ''r'', ''{"state":"done"}'', 2)', s), 'what came is written down at Goods in');
  perform pg_temp.no(format('select public.monitor_save_record(%L, ''stock-move'', ''z'', ''{"item":"bar","qty":5,"why":"received"}'')', s), 'what came is written down at Goods in');
  perform pg_temp.no(format('select public.monitor_remove_record(%L, ''receipt'', ''r'', 2)', s), 'a delivery can not be removed', '42501');
  perform pg_temp.no(format('select public.monitor_goods_keep(%L, ''receipt'', ''r'', ''{}'', ''x'')', s), 'permission denied%', '42501');
  perform pg_temp.no(format('select public.monitor_goods(%L, %L)', s, '{"do":"arrive","id":"no spaces"}'), 'this id can not be used');
end $$;
-- A viewer reads and changes nothing; a stranger and nobody get nothing.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000084', false);
do $$ declare s uuid := '00000000-0000-0000-0000-00000000b0b0'; begin
  assert (select count(*) from public.monitor_list_records(s, array['receipt', 'offer'])) = 1, 'a viewer reads deliveries, not quotes';
  perform pg_temp.no(format('select public.monitor_goods(%L, %L)', s, '{"do":"settle","id":"r","what":"back","why":"x"}'), 'your role on this site can look%', '42501');
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000085', false);
select pg_temp.no('select public.monitor_goods(''00000000-0000-0000-0000-00000000b0b0'', ''{}'')', 'no such site', '42501') \g /dev/null
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.no('select public.monitor_goods(''00000000-0000-0000-0000-00000000b0b0'', ''{}'')', 'not signed in', '28000') \g /dev/null
-- All or nothing: the stock move can't be kept, so neither is the decision, and the order still says 10 wait for one.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000081', false);
do $$ declare s uuid := '00000000-0000-0000-0000-00000000b0b0'; begin
  perform public.monitor_save_record(s, 'hold', 'h', '{"about":"item:bar","why":"Odd","open":true}');
end $$;
reset role;
create function pg_temp.broken() returns trigger language plpgsql as $$ begin raise exception 'the disk is full'; end $$;
create trigger zz_broken before insert on public.monitor_records for each row when (new.kind = 'stock-move') execute function pg_temp.broken();
select pg_temp.no('select public.monitor_goods(''00000000-0000-0000-0000-00000000b0b0'', ''{"do":"settle","id":"r","what":"accept","why":"Fine"}'')', 'the disk is full', 'P0001') \g /dev/null
drop trigger zz_broken on public.monitor_records;
do $$ declare s uuid := '00000000-0000-0000-0000-00000000b0b0'; begin
  assert (select r.body ->> 'state' || ' ' || (p.body ->> 'aside') from public.monitor_records r, public.monitor_records p where r.site_id = s and r.kind = 'receipt' and p.site_id = s and p.kind = 'purchase' and p.id = 'p') = 'aside 10', 'half kept';
  assert public.monitor_stock_on_hand(s, 'bar') = 90, 'only the good part is in stock';
  perform public.monitor_goods(s, '{"do":"settle","id":"r","what":"accept","why":"Fine"}');
  assert public.monitor_stock_on_hand(s, 'bar') = 100 and (select body ->> 'state' from public.monitor_records where site_id = s and kind = 'purchase' and id = 'p') = 'received';
  assert (select count(*) from public.monitor_record_log where site_id = s and kind = 'receipt') = 3, 'every step is in the history';
  -- The way past the guard closes with the step that opened it.
  perform pg_temp.no(format('select public.monitor_save_record(%L, ''stock-move'', ''z'', ''{"item":"bar","qty":5,"why":"received"}'')', s), 'what came is written down at Goods in');
end $$;
-- Deleting an account, and the site, still work.
delete from auth.users where id = '00000000-0000-0000-0000-000000000083';
delete from public.monitor_sites where id = '00000000-0000-0000-0000-00000000b0b0';
do $$ begin assert not exists (select 1 from public.monitor_records where site_id = '00000000-0000-0000-0000-00000000b0b0'); end $$;
delete from auth.users where email like '%@buy.test';
select 'buying.sql: all tests passed';
