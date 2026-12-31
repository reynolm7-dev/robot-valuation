-- Tests for drawings.sql: who may, and what the tables keep. The rules themselves are put to the demo and the database in drawing-same.mjs.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table t_draw (site uuid); grant all on t_draw to authenticated, anon;
insert into t_draw select id from public.monitor_sites where name = 'Self serve A';
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare s uuid := (select site from t_draw); begin
  perform public.monitor_save_drawing(s, 'dr', 0, '{"number":"D-1","rev":"A","name":"Bracket"}'); perform public.monitor_move_drawing(s, 'dr', 1, 1, 'review'); perform public.monitor_move_drawing(s, 'dr', 2, 1, 'approved');
  begin perform count(*) from public.monitor_drawings; raise exception 'read the drawings'; exception when insufficient_privilege then null; end;
  begin update public.monitor_drawing_revisions set state = 'approved'; raise exception 'changed a revision'; exception when insufficient_privilege then null; end;
  begin insert into public.monitor_drawing_events (site_id, drawing, n, state, who) values (s, 'dr', 1, 'approved', 'x'); raise exception 'wrote an approval'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_drawing_must(s, '{"drawing":"dr","n":1}'); raise exception 'called must'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ declare s uuid := (select site from t_draw); begin
  begin perform public.monitor_list_drawings(s); raise exception 'read by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_save_drawing(s, 'dr', 3, '{}'); raise exception 'saved by a stranger'; exception when insufficient_privilege then null; end;
  begin perform public.monitor_move_drawing(s, 'dr', 3, 1, 'withdrawn', 'x'); raise exception 'moved by a stranger'; exception when insufficient_privilege then null; end;
end $$;
reset role; set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin begin perform public.monitor_list_drawings((select site from t_draw)); raise exception 'read by nobody'; exception when insufficient_privilege then null; end; end $$;
reset role;
do $$ begin insert into public.monitor_drawing_revisions (site_id, drawing, n, body, state, who) select site, 'dr', 2, '{"rev":"B","name":"x"}', 'approved', 'x' from t_draw; raise exception 'two approved at once';
exception when unique_violation then null; end $$;
\echo ' drawings.sql: all tests passed'
