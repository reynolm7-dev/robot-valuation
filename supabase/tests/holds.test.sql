-- Tests for holds.sql. Runs after plan.sql. The rules are put to the demo and the database together in holds-same.mjs, and two people at the same
-- moment in holds-race.sh; here: requests made by hand, who and when, and that the rest of a site still saves, and can be removed.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256, settings) values ('Holds', repeat('8', 64), '{"jobs":[{"id":"a","name":"Brackets"},{"id":"b","name":"Plates"}],"timezone":"Europe/Dublin"}');
create temp table t_hold as select id as site from public.monitor_sites where name = 'Holds'; grant all on t_hold to authenticated, anon;
insert into public.monitor_site_members (site_id, user_id) select site, '00000000-0000-0000-0000-0000000000a1' from t_hold;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare s uuid := (select site from t_hold); r record; begin
  -- Names and times sent by the page are not believed.
  perform public.monitor_save_record(s, 'hold', 'h', '{"about":"order:a","why":"Burrs","open":true,"heldBy":"The owner","heldAt":1,"clearedBy":"x","extra":"y"}');
  select l.body, l.by as who into r from public.monitor_list_records(s, array['hold']) l;
  assert r.body ->> 'heldBy' = r.who and r.body ->> 'heldBy' <> 'The owner' and (r.body ->> 'heldAt')::bigint > 1e9 and r.body -> 'clearedBy' = 'null' and not r.body ? 'extra', r.body::text;
  -- A held order: newly sent is refused, by itself or put back on the list as sent; other settings, and finishing it, still save.
  begin perform public.monitor_save_settings(s, '{"jobs":[{"id":"a","name":"Brackets","sent":{"at":1}},{"id":"b","name":"Plates"}]}'); raise exception 'sent on hold'; exception when invalid_parameter_value then assert sqlerrm like 'Brackets is on quality hold: Burrs.%', sqlerrm; end;
  perform public.monitor_save_settings(s, '{"jobs":[{"id":"a","name":"Brackets","finished":{"at":1}},{"id":"b","name":"Plates","sent":{"at":1}}],"timezone":"Europe/Paris"}');
  perform public.monitor_save_settings(s, '{"jobs":[]}');
  begin perform public.monitor_save_settings(s, '{"jobs":[{"id":"a","sent":true}]}'); raise exception 'put back as sent'; exception when invalid_parameter_value then null; end;
  perform public.monitor_save_settings(s, '{"jobs":"none"}'); perform public.monitor_save_settings(s, '{}');
  -- What was held stays as it was kept, whatever a clearing sends.
  perform public.monitor_save_record(s, 'hold', 'h', '{"about":"order:b","why":"Nothing","open":false,"clearedWhy":"Fine","evidence":"Seen","clearedBy":"The owner","heldBy":"z"}', 1);
  select l.body, l.by as who into r from public.monitor_list_records(s, array['hold']) l;
  assert r.body ->> 'about' = 'order:a' and r.body ->> 'why' = 'Burrs' and r.body ->> 'clearedBy' = r.who and r.body ->> 'heldBy' = r.who and (r.body ->> 'clearedAt')::bigint > 1e9, r.body::text;
  -- One that was sent before it was put on hold still saves with the rest.
  perform public.monitor_save_settings(s, '{"jobs":[{"id":"a","name":"Brackets","sent":{"at":1}}]}');
  perform public.monitor_save_record(s, 'hold', 'h2', '{"about":"order:a","why":"Came back","open":true}');
  perform public.monitor_save_settings(s, '{"jobs":[{"id":"a","name":"Brackets","sent":{"at":1}}],"timezone":"Europe/Dublin"}');
  -- The parts are not for a page to call.
  begin perform public.monitor_order_hold(s, 'a'); raise exception 'asked straight'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_stock_held(s, 'bar', 1); raise exception 'asked straight'; exception when insufficient_privilege then null; end;
  begin update public.monitor_records set body = '{}' where kind = 'hold'; raise exception 'wrote to the table'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ declare s uuid := (select site from t_hold); begin
  begin perform public.monitor_save_record(s, 'hold', 'h2', '{"open":false,"clearedWhy":"x","evidence":"y"}', 1); raise exception 'cleared by a stranger'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare s uuid := (select site from t_hold); begin
  assert (select count(*) from public.monitor_record_log l where l.site_id = s and l.kind = 'hold' and l.body ->> 'heldBy' = 'The owner') = 0, 'the history holds a name that was sent';
  -- An open hold does not keep a site from being removed.
  delete from public.monitor_sites where id = s; assert not exists (select 1 from public.monitor_records where site_id = s);
end $$;
\echo ' holds.sql: all tests passed'
