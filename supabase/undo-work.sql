-- The way back from work.sql, for a site built before it or with HALBERD_TEAM=0: answers, tasks and repairs go back into the settings as they
-- stand now. Run it only to undo, then put the older site live. Until that is done, pages built for work.sql can't load a site: that is
-- better than showing every problem as one nobody has looked at. Roles and limits (team.sql) can stay. The history stays in monitor_work_log.
-- It runs whole or not at all: it stops if a site's lists no longer fit in its settings (64,000 bytes). Safe to re-run; work.sql can be run again after it.
begin;
lock table public.monitor_work in exclusive mode;
drop trigger if exists monitor_guard_work on public.monitor_sites;
update public.monitor_sites s set settings = s.settings || l.lists
  from (select g.site_id, jsonb_object_agg(g.list, g.entries) as lists
    from (select w.site_id, w.list, jsonb_agg(w.body order by w.pos desc) as entries from public.monitor_work w group by w.site_id, w.list) g group by g.site_id) l
  where l.site_id = s.id;
insert into public.monitor_work_log (site_id, list, id, rev, act, body, who) select w.site_id, w.list, w.id, w.rev, 'moved back', w.body, 'Halberd' from public.monitor_work w;
delete from public.monitor_work;
drop function if exists public.monitor_do_work(uuid, jsonb, bigint);
drop function if exists public.monitor_list_work(uuid);
commit;
