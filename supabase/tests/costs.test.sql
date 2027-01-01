-- Who reads the money records (team.sql, monitor_sees_costs): a part's price, the factory's monthly costs, its leases and its plans for a robot are an
-- owner's and a manager's. Everyone still works with the part itself, and no save by someone who can't see the price changes it.
\set ON_ERROR_STOP on
set client_min_messages = warning;
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000' || x)::uuid, 'costs-' || x || '@example.test' from unnest(array['71','72','73','74','75']) x on conflict do nothing;
insert into public.monitor_sites (id, name, token_sha256) values ('00000000-0000-0000-0000-00000000c057', 'Costed', repeat('c5', 32));
insert into public.monitor_site_members (site_id, user_id, role) select '00000000-0000-0000-0000-00000000c057', ('00000000-0000-0000-0000-0000000000' || x)::uuid, r
  from (values ('71', 'owner'), ('72', 'manager'), ('73', 'technician'), ('74', 'viewer')) v(x, r);
create function pg_temp.be(x text) returns void language sql as $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || x, false) $$;
create function pg_temp.price() returns jsonb language sql as $$ select body -> 'price' from public.monitor_records where site_id = '00000000-0000-0000-0000-00000000c057' and kind = 'part' and id = 'p' $$;
create function pg_temp.says(q text) returns text language plpgsql as $$ begin execute q; return 'done'; exception when insufficient_privilege then return sqlerrm; end $$;
set role authenticated; select pg_temp.be('72') \g /dev/null
do $$ declare s uuid := '00000000-0000-0000-0000-00000000c057'; begin
  perform public.monitor_save_record(s, 'part', 'p', '{"name":"Bracket","price":41.5,"route":[{"station":"r"}]}');
  perform public.monitor_save_record(s, 'part', 'free', '{"name":"Shim","price":null}');
  perform public.monitor_save_record(s, 'cost', '2026-12', '{"rent":777}'); perform public.monitor_save_record(s, 'agreement', 'a', '{"monthly":777}'); perform public.monitor_save_record(s, 'case', 'c', '{"price":777}');
  perform public.monitor_save_record(s, 'item', 'bar', '{"name":"Bar","unit":"kg","cost":3}');
end $$;
do $$ declare who text; s uuid := '00000000-0000-0000-0000-00000000c057'; n int; b jsonb; begin
  foreach who in array array['71', '72', '73', '74'] loop
    perform pg_temp.be(who);
    select count(*), jsonb_object_agg(r.kind || ':' || r.id, r.body) into n, b from public.monitor_list_records(s, array['part', 'cost', 'agreement', 'case', 'item']) r;
    if who in ('71', '72') then assert n = 6 and b -> 'part:p' -> 'price' = '41.5' and b -> 'cost:2026-12' -> 'rent' = '777', who || ' reads all of it: ' || b::text;
    else assert n = 3 and b::text !~ '777|41.5|price', who || ' reads no price, cost or lease: ' || b::text;
      assert b -> 'part:p' -> 'route' = '[{"station":"r"}]' and b -> 'item:bar' ->> 'name' = 'Bar', who || ' reads the part and the item'; end if;
  end loop;
  perform pg_temp.be('75'); begin perform public.monitor_list_records(s, array['part']); raise exception 'a stranger read it'; exception when insufficient_privilege then null; end;
end $$;
-- A technician changes the part they see: the price they don't see stays, and they can't send one, guess one or take one away.
select pg_temp.be('73') \g /dev/null
do $$ declare s text := 'select public.monitor_%s_record(''00000000-0000-0000-0000-00000000c057'', %s)'; r text; begin
  perform public.monitor_save_record('00000000-0000-0000-0000-00000000c057', 'part', 'p', '{"name":"Bracket","route":[{"station":"r"},{"station":"t"}]}', 1);
  perform public.monitor_save_record('00000000-0000-0000-0000-00000000c057', 'part', 'p', '{"name":"Bracket","price":null,"route":[]}', 2);
  perform public.monitor_save_record('00000000-0000-0000-0000-00000000c057', 'part', 'free', '{"name":"Shim 2"}', 1);
  perform public.monitor_save_record('00000000-0000-0000-0000-00000000c057', 'part', 'new', '{"name":"Plate","price":null}');
  foreach r in array array[format(s, 'save', '''part'', ''p'', ''{"name":"Bracket","price":41.5}'', 3'), format(s, 'save', '''part'', ''p'', ''{"name":"Bracket","price":"9"}'', 3'), format(s, 'save', '''part'', ''n2'', ''{"name":"Nut","price":1}'''),
    format(s, 'save', '''cost'', ''2026-11'', ''{}'''), format(s, 'save', '''agreement'', ''a'', ''{}'', 1'), format(s, 'save', '''case'', ''c'', ''{}'', 1'), format(s, 'remove', '''cost'', ''2026-12'', 1'), format(s, 'remove', '''part'', ''p'', 3')] loop
    assert pg_temp.says(r) ~ 'an owner or a manager', r || ': ' || pg_temp.says(r);
  end loop;
  perform public.monitor_remove_record('00000000-0000-0000-0000-00000000c057', 'part', 'new', 1);
end $$;
reset role;
do $$ begin assert pg_temp.price() = '41.5', 'the price stayed: ' || coalesce(pg_temp.price()::text, 'gone');
  assert (select body -> 'route' = '[]' and rev = 3 from public.monitor_records where site_id = '00000000-0000-0000-0000-00000000c057' and kind = 'part' and id = 'p'), 'and the change was kept';
  assert (select body -> 'price' = 'null' from public.monitor_records where site_id = '00000000-0000-0000-0000-00000000c057' and id = 'free'), 'a part with no price still has none';
  assert (select bool_and(body -> 'price' = '41.5') from public.monitor_record_log where site_id = '00000000-0000-0000-0000-00000000c057' and id = 'p'), 'the history has it in every version';
  assert not has_function_privilege('authenticated', 'public.monitor_sees_costs(uuid)', 'execute') and not has_function_privilege('anon', 'public.monitor_keep_costs()', 'execute'), 'nobody calls these';
end $$;
-- An owner changes it and takes it away. Records written in the SQL editor are left as they are.
set role authenticated; select pg_temp.be('71') \g /dev/null
do $$ declare s uuid := '00000000-0000-0000-0000-00000000c057'; begin perform public.monitor_save_record(s, 'part', 'p', '{"name":"Bracket","price":42}', 3); assert pg_temp.says('select 1') = 'done'; end $$;
reset role; select set_config('request.jwt.claim.sub', '', false) \g /dev/null
do $$ begin assert pg_temp.price() = '42'; update public.monitor_records set body = body - 'price' where site_id = '00000000-0000-0000-0000-00000000c057' and id = 'p'; assert pg_temp.price() is null, 'the SQL editor may'; end $$;
-- The way back: run twice, every member reads it all again. And forward again with the two files.
\ir ../undo-costs.sql
\ir ../undo-costs.sql
set role authenticated; select pg_temp.be('74') \g /dev/null
do $$ begin assert (select count(*) from public.monitor_list_records('00000000-0000-0000-0000-00000000c057', array['cost', 'agreement', 'case'])) = 3, 'as it was before'; end $$;
reset role; select set_config('request.jwt.claim.sub', '', false) \g /dev/null
\ir ../records.sql
\ir ../team.sql
set role authenticated; select pg_temp.be('74') \g /dev/null
do $$ begin assert (select count(*) from public.monitor_list_records('00000000-0000-0000-0000-00000000c057', array['cost', 'agreement', 'case'])) = 0, 'kept from them again'; end $$;
reset role; select set_config('request.jwt.claim.sub', '', false) \g /dev/null
delete from public.monitor_sites where name = 'Costed';
select 'team.sql, who reads costs: all tests passed';
