-- Rules that leave the building (STA-103). Run after alerts.sql and sites.sql, in the Supabase SQL editor. Safe to re-run.
--
-- A site's settings may hold rules: [{ id, name, on, when, if, then }], saved from the app's Rules page. The app works
-- out every rule itself (monitor/automations.mjs) for to-dos and the timeline. This file does the part only the
-- database can do: on each hourly summary, a rule that starts "when a check reaches a level" and says "post to team
-- chat", "open a work order" or "email the site's contact" sends that, at most once a day per rule and robot.
-- Rules never reach a robot. Halberd reads robots and never sends them a command.
--
-- The rule shape is checked here too, so a hand-made settings object can't make this send anything odd.

-- Whether a finding's check matches a check as picked on the Rules page. Same as checkMatches in automations.mjs.
create or replace function public.monitor_rule_check_matches(p_pick text, p_check text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_pick when 'Any check' then true when 'Joint current' then p_check like '% joint current' else p_pick = p_check end
$$;

-- Whether an hour of the day is inside a window; a window may run past midnight. Same as inWindow in automations.mjs.
create or replace function public.monitor_rule_in_window(p_hour int, p_from int, p_to int) returns boolean
language sql immutable set search_path = '' as $$
  select case when p_from is null or p_to is null then true
              when p_from < p_to then p_hour >= p_from and p_hour < p_to
              else p_hour >= p_from or p_hour < p_to end
$$;

create or replace function public.monitor_rules_on_upload() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_site record; r jsonb; f jsonb; a jsonb; v_tz text; v_at timestamptz; v_local timestamp; v_serial text; v_robot text;
  v_level int; v_hit jsonb; v_id bigint; v_subject text; v_text text; v_sent int; v_n int := 0;
begin
  if new.kind <> 'summary' or jsonb_typeof(new.body -> 'findings') is distinct from 'array' then return new; end if;
  select id, name, contact_email, settings into v_site from public.monitor_sites where id = new.site_id;
  if jsonb_typeof(v_site.settings -> 'rules') is distinct from 'array' then return new; end if;
  v_tz := coalesce(v_site.settings ->> 'timezone', 'Europe/Dublin');
  if not exists (select 1 from pg_timezone_names where name = v_tz) then v_tz := 'Europe/Dublin'; end if;
  v_at := (new.body ->> 'periodFrom')::timestamptz;
  v_local := v_at at time zone v_tz;
  v_serial := left(new.body #>> '{robot,serial}', 60);
  v_robot := coalesce(nullif(trim(concat_ws(' ', new.body #>> '{robot,model}', v_serial)), ''), 'Robot');
  for r in select v from jsonb_array_elements(v_site.settings -> 'rules') with ordinality x(v, i) where i <= 20 loop
    continue when jsonb_typeof(r) <> 'object' or r ->> 'on' = 'false' or r #>> '{when,type}' is distinct from 'check'
      or coalesce(r ->> 'id', '') !~ '^[a-z0-9]{4,16}$' or jsonb_typeof(r -> 'then') is distinct from 'array';
    -- Only on the robots picked, if any.
    continue when jsonb_typeof(r #> '{if,robots}') = 'array' and jsonb_array_length(r #> '{if,robots}') > 0
      and not (r #> '{if,robots}') ? coalesce(left(public.monitor_robot_at(new.site_id, v_serial, v_at), 60), '');   -- the same robot after a new controller (jobs.sql)
    -- Only in the hours picked, if any.
    continue when not public.monitor_rule_in_window(extract(hour from v_local)::int,
      case when r #>> '{if,from}' ~ '^\d{1,2}$' then (r #>> '{if,from}')::int end,
      case when r #>> '{if,to}' ~ '^\d{1,2}$' then (r #>> '{if,to}')::int end);
    v_level := case r #>> '{when,level}' when 'act' then 2 when 'watch' then 1 end;
    continue when v_level is null;
    select x into v_hit from jsonb_array_elements(new.body -> 'findings') x
     where (case x ->> 'level' when 'act' then 2 when 'watch' then 1 else 0 end) >= v_level
       and public.monitor_rule_check_matches(r #>> '{when,check}', x ->> 'check')
     order by (x ->> 'level' = 'act') desc limit 1;
    continue when v_hit is null;
    continue when not exists (select 1 from jsonb_array_elements(r -> 'then') t where t ->> 'type' in ('chat', 'workorder', 'email'));
    v_subject := format('Rule "%s": %s at %s, %s (%s)', left(r ->> 'name', 60), left(v_hit ->> 'check', 60),
      case v_hit ->> 'level' when 'act' then 'Act now' else 'Watch' end, v_robot, v_site.name);
    insert into public.monitor_alerts (site_id, key, subject, sent_to)
    values (new.site_id, format('rule|%s|%s|%s', r ->> 'id', coalesce(v_serial, v_robot), v_local::date), v_subject, 0)
    on conflict (site_id, key) do nothing returning id into v_id;
    continue when v_id is null;   -- this rule already went out for this robot today
    v_text := concat_ws(E'\n', format('%s at %s, in the hour starting %s:', v_robot, v_site.name, to_char(v_local, 'YYYY-MM-DD HH24:MI')),
      format('- %s: %s', left(v_hit ->> 'check', 60), left(v_hit ->> 'detail', 300)),
      '', format('Sent by the rule "%s", set up on the Rules page. Halberd only reads the robot''s data.', left(r ->> 'name', 60)));
    v_sent := 0;
    for a in select * from jsonb_array_elements(r -> 'then') loop
      if a ->> 'type' = 'chat' then
        v_sent := v_sent + public.monitor_send_hooks(new.site_id, v_subject, v_text, null, 'chat');
      elsif a ->> 'type' = 'workorder' then
        v_sent := v_sent + public.monitor_send_hooks(new.site_id, v_subject, v_text,
          jsonb_build_object('event', 'rule', 'rule', left(r ->> 'name', 60), 'site', v_site.name, 'robot', v_robot,
            'checks', jsonb_build_array(v_hit ->> 'check'), 'hour_from', new.body ->> 'periodFrom',
            'priority', case v_hit ->> 'level' when 'act' then 'high' else 'medium' end), 'workorder');
      elsif a ->> 'type' = 'email' and v_site.contact_email is not null then
        if public.monitor_send_email(v_site.contact_email, v_subject, v_text) then v_sent := v_sent + 1; end if;
      end if;
    end loop;
    if v_sent = 0 then delete from public.monitor_alerts where id = v_id;   -- went nowhere: don't count it
    else update public.monitor_alerts set sent_to = v_sent where id = v_id; v_n := v_n + 1; end if;
  end loop;
  return new;
exception when others then
  return new;   -- never lose an upload because a rule failed
end $$;
revoke all on function public.monitor_rules_on_upload() from public, anon, authenticated;
drop trigger if exists monitor_rules_on_upload on public.monitor_uploads;
create trigger monitor_rules_on_upload after insert on public.monitor_uploads
  for each row execute function public.monitor_rules_on_upload();
