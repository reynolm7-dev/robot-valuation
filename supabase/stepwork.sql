-- What people report at each step of an order in the released plan. Run after records.sql, holds.sql and running.sql, and before plan.sql. Safe to re-run.
-- monitor/stepwork.mjs keeps the same rules for demos; supabase/tests/stepwork-same.mjs puts the same requests to both.
--
-- A report is added, never changed or deleted: the newest one at a step says where it stands, with the totals so far. It names the
-- plan version and the last report its sender saw, so work to an old plan, or over someone else's report, is refused. No step takes
-- more good parts than the step before has given. One request sent twice is kept once.
--
-- What a person reports is not what a cell counted, and nothing here marks an order finished or reaches a machine.

do $$ begin
  if to_regprocedure('public.monitor_order_hold(uuid, text)') is null then raise exception 'run supabase/holds.sql first, then this file'; end if;
  if to_regprocedure('public.monitor_step_method(uuid, text, int, text)') is null then raise exception 'run supabase/running.sql first, then this file'; end if;
end $$;

create table if not exists public.monitor_step_reports (
  site_id uuid not null references public.monitor_sites (id) on delete cascade,
  id      text not null check (id ~ '^[A-Za-z0-9._:-]{1,80}$'),        -- the request's own ID
  job     text not null check (length(job) between 1 and 80),
  step    int not null check (step between 1 and 100),
  n       int not null check (n > 0),                                  -- 1, 2, 3 at that step
  version int not null,                                                -- the plan it was made under
  what    text not null check (what in ('start', 'count', 'block', 'clear', 'done', 'reopen')),
  state   text not null check (state in ('waiting', 'going', 'blocked', 'done')),
  good    int not null check (good between 0 and 1000000),
  scrap   int not null check (scrap between 0 and 1000000),
  why     text check (length(why) between 1 and 200),
  began   timestamptz,
  who     text not null,
  user_id uuid references auth.users (id) on delete set null,
  at      timestamptz not null default clock_timestamp(),
  primary key (site_id, id),
  unique (site_id, job, step, n),
  check ((state = 'blocked') = (why is not null))
);
-- Parts that wait for rework and how many of the good came good after it; the revision of the instruction it was worked to; what a check found; and, for a
-- report made with no connection, when its device says it was made (at is when it arrived).
alter table public.monitor_step_reports add column if not exists rework int not null default 0 check (rework between 0 and 1000000);
alter table public.monitor_step_reports add column if not exists mended int not null default 0 check (mended between 0 and 1000000);
alter table public.monitor_step_reports add column if not exists method text check (length(method) <= 80);
alter table public.monitor_step_reports add column if not exists found jsonb;
alter table public.monitor_step_reports add column if not exists made timestamptz;
alter table public.monitor_step_reports add column if not exists hours numeric(8, 2) check (hours > 0 and hours <= 100000);   -- people's hours at the step so far, all of them together
-- Who was doing it, who set it up and who was there with them: ids of people (people.sql), from the newest start or takeover on.
alter table public.monitor_step_reports add column if not exists person text check (length(person) <= 80);
alter table public.monitor_step_reports add column if not exists setter text check (length(setter) <= 80);
alter table public.monitor_step_reports add column if not exists beside text check (length(beside) <= 80);
alter table public.monitor_step_reports drop constraint if exists monitor_step_reports_what_check, drop constraint if exists monitor_step_reports_state_check, drop constraint if exists monitor_step_reports_check;
alter table public.monitor_step_reports add constraint monitor_step_reports_what_check check (what in ('start', 'count', 'mend', 'block', 'clear', 'done', 'pass', 'fail', 'reopen', 'hours', 'take')),
  add constraint monitor_step_reports_state_check check (state in ('waiting', 'going', 'blocked', 'checking', 'done')),
  add constraint monitor_step_reports_check check (state <> 'blocked' or why is not null);   -- one sent back says why too, until it is finished
create index if not exists monitor_step_reports_at on public.monitor_step_reports (site_id, at desc);
alter table public.monitor_step_reports enable row level security;     -- no policies: reached only through the functions below
revoke all on public.monitor_step_reports from anon, authenticated;

-- p_ask: { id, job, step, version, n, what, good, scrap, rework, why, method, found, made, person, setter, beside }. The site's row is held, so a release and every other report wait.
create or replace function public.monitor_report_step(p_site uuid, p_ask jsonb) returns void
language plpgsql security definer set search_path = '' set lock_timeout = '5s' as $$
declare
  v_job text := p_ask ->> 'job'; v_what text := p_ask ->> 'what'; v_why text := case when jsonb_typeof(p_ask -> 'why') = 'string' then regexp_replace(p_ask ->> 'why', '^\s+|\s+$', '', 'g') else '' end;
  v_step int := case when jsonb_typeof(p_ask -> 'step') = 'number' and (p_ask ->> 'step')::numeric between 1 and 100 and (p_ask ->> 'step')::numeric % 1 = 0 then (p_ask ->> 'step')::numeric::int end;
  v_good int := case when jsonb_typeof(p_ask -> 'good') = 'number' and (p_ask ->> 'good')::numeric between 0 and 1000000 and (p_ask ->> 'good')::numeric % 1 = 0 then (p_ask ->> 'good')::numeric::int end;
  v_scrap int := case when jsonb_typeof(p_ask -> 'scrap') = 'number' and (p_ask ->> 'scrap')::numeric between 0 and 1000000 and (p_ask ->> 'scrap')::numeric % 1 = 0 then (p_ask ->> 'scrap')::numeric::int end;
  v_kept public.monitor_step_reports; v_now public.monitor_step_reports; v_before public.monitor_step_reports; v_after public.monitor_step_reports; v_version int; v_orders jsonb; v_order jsonb; v_no text; v_left int;
  v_rework int := case when jsonb_typeof(p_ask -> 'rework') = 'number' and (p_ask ->> 'rework')::numeric between 0 and 1000000 and (p_ask ->> 'rework')::numeric % 1 = 0 then (p_ask ->> 'rework')::numeric::int end;
  v_hours numeric := case when jsonb_typeof(p_ask -> 'hours') = 'number' and (p_ask ->> 'hours')::numeric > 0 and (p_ask ->> 'hours')::numeric <= 100000 and (p_ask ->> 'hours')::numeric % 0.01 = 0 then (p_ask ->> 'hours')::numeric end;
  v_to jsonb; v_found jsonb; v_taken int; v_before_good int; v_after_taken int;
  v_made timestamptz := case when jsonb_typeof(p_ask -> 'made') = 'number' and (p_ask ->> 'made')::numeric between 0 and extract(epoch from clock_timestamp()) then to_timestamp(floor((p_ask ->> 'made')::numeric)::double precision) end;
begin
  perform public.monitor_plan_gate(p_site);
  if (select count(*) from public.monitor_step_reports r where r.site_id = p_site and r.at > now() - interval '1 minute') >= 300 then
    raise exception 'too many changes at once: try again shortly' using errcode = '54000'; end if;
  perform 1 from public.monitor_sites s where s.id = p_site for no key update;
  select * into v_kept from public.monitor_step_reports r where r.site_id = p_site and r.id = p_ask ->> 'id';
  if found then
    if (v_kept.job, v_kept.step, v_kept.what) is distinct from (v_job, v_step, v_what) then raise exception 'this report was already used for another step' using errcode = '22023'; end if;
    return;
  end if;
  select p.version, p.body -> 'orders' into v_version, v_orders from public.monitor_plans p where p.site_id = p_site order by p.version desc limit 1;
  if not found then raise exception 'no plan has been released yet' using errcode = '22023'; end if;
  if p_ask -> 'version' is distinct from to_jsonb(v_version) then
    raise exception 'version % of the plan has been released since: read it first', v_version using errcode = '40001'; end if;
  select o into v_order from jsonb_array_elements(v_orders) o where o ->> 'job' = v_job limit 1;
  if v_order is null then raise exception 'that order is not in the plan' using errcode = '22023'; end if;
  if not exists (select 1 from public.monitor_sites s, public.monitor_open_jobs(s.settings) j where s.id = p_site and j.id = v_job) then
    raise exception '% is no longer open', v_order ->> 'name' using errcode = '22023'; end if;
  if v_step is null or v_order -> 'steps' -> (v_step - 1) is null then raise exception 'that step is not in the plan' using errcode = '22023'; end if;
  if v_what is null or v_what not in ('start', 'count', 'mend', 'block', 'clear', 'done', 'pass', 'fail', 'reopen', 'hours', 'take') then raise exception 'that is not something a step can be told' using errcode = '22023'; end if;
  if v_made < now() - interval '7 days' then raise exception 'this was reported more than 7 days ago: look at the step and report it again' using errcode = '22023'; end if;
  v_no := case when v_what <> 'block' then public.monitor_order_hold(p_site, v_job) end;
  if v_no is not null then raise exception '% is %. Only a stop can be reported until the hold is cleared', v_order ->> 'name', v_no using errcode = '22023'; end if;
  if v_what <> 'block' then
    v_to := public.monitor_step_method(p_site, v_order ->> 'part', v_step, v_order -> 'steps' -> (v_step - 1) ->> 'station');
    if v_to ->> 'state' = 'withdrawn' then raise exception 'the instruction for this step was withdrawn. Only a stop can be reported until there is a new one' using errcode = '22023'; end if;
    if v_to is not null and p_ask ->> 'method' is distinct from v_to ->> 'id' then raise exception 'revision % of the instruction is the one to work to: read it first', v_to ->> 'n' using errcode = '40001'; end if;
  end if;

  select * into v_now from public.monitor_step_reports r where r.site_id = p_site and r.job = v_job and r.step = v_step order by r.n desc limit 1;
  if not found then v_now.n := 0; v_now.state := 'waiting'; v_now.good := 0; v_now.scrap := 0; v_now.rework := 0; v_now.mended := 0; end if;
  if p_ask -> 'n' is distinct from to_jsonb(v_now.n) then
    if v_now.n = 0 then raise exception 'nothing is reported on this step yet: look at it again' using errcode = '40001'; end if;
    raise exception 'there is a newer report on this step, by %: look at it again', v_now.who using errcode = '40001'; end if;
  select * into v_before from public.monitor_step_reports r where r.site_id = p_site and r.job = v_job and r.step = v_step - 1 order by r.n desc limit 1;
  select * into v_after from public.monitor_step_reports r where r.site_id = p_site and r.job = v_job and r.step = v_step + 1 order by r.n desc limit 1;
  v_taken := v_now.good + v_now.scrap + v_now.rework; v_before_good := coalesce(v_before.good, 0); v_after_taken := v_after.good + v_after.scrap + v_after.rework;

  if v_what = 'reopen' then
    if v_now.state <> 'done' then v_no := 'this step is not finished';
    elsif v_after.state = 'done' then v_no := format('step %s is finished: open that one again first', v_step + 1); end if;
    v_now.state := 'going';
  elsif v_now.state = 'done' then v_no := 'this step is finished: open it again to change it';
  elsif v_what in ('pass', 'fail') then
    if v_now.state <> 'checking' then v_no := 'this step is not waiting for a check';
    elsif v_what = 'fail' then
      if length(v_why) not between 1 and 200 then v_no := 'say what is wrong, in up to 200 characters'; end if;
      v_now.state := 'going'; v_now.why := v_why;
    else
      v_no := public.monitor_checks_no(coalesce(v_to -> 'checks', '[]'), p_ask -> 'found');
      v_found := jsonb_build_object('values', p_ask -> 'found', 'finished', v_now.who); v_now.state := 'done'; v_now.why := null;
    end if;
  elsif v_now.state = 'checking' then v_no := 'this step waits for its check: pass it or send it back';
  elsif v_what = 'hours' then
    if v_now.began is null then v_no := 'start this step first';
    elsif exists (select 1 from public.monitor_records r where r.site_id = p_site and r.kind = 'time' and r.body ->> 'job' = v_job and r.body -> 'step' = to_jsonb(v_step) and r.body ->> 'state' <> 'back') then v_no := 'the hours at this step are kept by name, so no total is typed';
    elsif v_hours is null then v_no := 'say the hours spent at this step so far, above 0, to two decimals at most';
    elsif v_hours = v_now.hours then v_no := 'those are the hours already kept'; end if;
    v_now.hours := v_hours;
  elsif v_what = 'take' then
    if v_now.began is null then v_no := 'start this step first';
    elsif coalesce(p_ask ->> 'person', '') = '' then v_no := 'say who takes it over';
    elsif (p_ask ->> 'person', nullif(p_ask ->> 'beside', '')) is not distinct from (v_now.person, v_now.beside) then v_no := 'that is who is doing it already'; end if;
  elsif v_what = 'start' then
    if v_now.began is not null then v_no := 'this step has already begun';
    elsif v_now.state = 'blocked' then v_no := 'clear what is stopping it first';
    elsif v_step > 1 and coalesce(v_before.good, 0) = 0 then v_no := format('nothing good has come from step %s yet', v_step - 1); end if;
    v_now.state := 'going'; v_now.began := coalesce(v_made, clock_timestamp());
  elsif v_what = 'count' then
    if coalesce(p_ask -> 'rework', 'null') = 'null' then v_rework := v_now.rework; end if;
    if v_now.began is null then v_no := 'start this step first';
    elsif v_good is null or v_scrap is null or v_rework is null then v_no := 'say how many are good and how many are scrap, as whole numbers';
    elsif (v_good, v_scrap, v_rework) = (v_now.good, v_now.scrap, v_now.rework) then v_no := 'those are the figures already kept';
    elsif v_good < v_now.mended then v_no := format('%s came good after rework, so good can not be less', v_now.mended);
    elsif v_step > 1 and v_good + v_scrap + v_rework > v_before_good then v_no := format('only %s good have come from step %s', v_before_good, v_step - 1);
    elsif v_after_taken > v_good then v_no := format('step %s has already taken %s', v_step + 1, v_after_taken); end if;
    v_now.good := v_good; v_now.scrap := v_scrap; v_now.rework := v_rework;
  elsif v_what = 'mend' then
    if v_now.rework = 0 then v_no := 'nothing is waiting for rework at this step';
    elsif v_good is null or v_scrap is null or v_good + v_scrap = 0 then v_no := 'say how many came good and how many are scrap, as whole numbers';
    elsif v_good + v_scrap > v_now.rework then v_no := format('only %s %s waiting for rework', v_now.rework, case v_now.rework when 1 then 'is' else 'are' end); end if;
    if v_no is null then v_now.good := v_now.good + v_good; v_now.scrap := v_now.scrap + v_scrap; v_now.rework := v_now.rework - v_good - v_scrap; v_now.mended := v_now.mended + v_good; end if;
  elsif v_what = 'block' then
    if v_now.state = 'blocked' then v_no := 'this step is already stopped';
    elsif length(v_why) not between 1 and 200 then v_no := 'say what is stopping it, in up to 200 characters'; end if;
    v_now.state := 'blocked'; v_now.why := v_why;
  elsif v_what = 'clear' then
    if v_now.state <> 'blocked' then v_no := 'this step is not stopped'; end if;
    v_now.state := case when v_now.began is null then 'waiting' else 'going' end; v_now.why := null;
  else
    v_left := case when v_step > 1 then v_before_good - v_taken else 0 end;
    if v_now.began is null then v_no := 'start this step first';
    elsif v_now.state = 'blocked' then v_no := 'clear what is stopping it first';
    elsif v_taken = 0 then v_no := 'say how many were made first';
    elsif v_now.rework > 0 then v_no := format('%s %s still waiting for rework', v_now.rework, case v_now.rework when 1 then 'is' else 'are' end);
    elsif v_step > 1 and v_before.state is distinct from 'done' then v_no := format('step %s is not finished', v_step - 1);
    elsif v_left > 0 then v_no := format('%s %s still waiting at this step', v_left, case v_left when 1 then 'is' else 'are' end); end if;
    v_now.state := case when jsonb_array_length(coalesce(v_to -> 'checks', '[]')) > 0 then 'checking' else 'done' end; v_now.why := null;
  end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  -- Who is doing it: asked when it begins and when someone takes it over, and looked at again when it goes on after a stop or after it was finished.
  if (v_what in ('start', 'take', 'reopen') or v_what = 'clear' and v_now.began is not null) and to_regprocedure('public.monitor_start_no(uuid, text, text, text, text, boolean, timestamptz)') is not null then
    if v_what = 'start' or coalesce(p_ask ->> 'person', '') <> '' then v_now.person := nullif(p_ask ->> 'person', ''); v_now.beside := nullif(p_ask ->> 'beside', ''); end if;
    if v_what = 'start' then v_now.setter := nullif(p_ask ->> 'setter', ''); end if;
    v_order := v_order -> 'steps' -> (v_step - 1);
    execute 'select public.monitor_start_no($1, $2, $3, $4, $5, $6, $7)' into v_no using p_site, v_now.person, v_now.setter, v_now.beside, v_order ->> 'station',
      v_what = 'start' and coalesce(case when jsonb_typeof(v_order -> 'setup') = 'number' then (v_order ->> 'setup')::numeric > 0 end, false), coalesce(v_made, clock_timestamp());
    if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  end if;
  insert into public.monitor_step_reports (site_id, id, job, step, n, version, what, state, good, scrap, rework, mended, why, began, method, found, made, hours, person, setter, beside, who, user_id)
  values (p_site, p_ask ->> 'id', v_job, v_step, v_now.n + 1, v_version, v_what, v_now.state, v_now.good, v_now.scrap, v_now.rework, v_now.mended, v_now.why, v_now.began, v_to ->> 'id', v_found, v_made, v_now.hours, v_now.person, v_now.setter, v_now.beside, public.monitor_member_name(), auth.uid());
exception when lock_not_available then
  raise exception 'the plan did not answer, so nothing was kept: try again' using errcode = '55P03';
end $$;
revoke all on function public.monitor_report_step(uuid, jsonb) from public, anon;
grant execute on function public.monitor_report_step(uuid, jsonb) to authenticated;

-- The newest report at every step, and the last 300 of all of them, newest first.
create or replace function public.monitor_list_steps(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.monitor_plan_gate(p_site);
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'job', r.job, 'step', r.step, 'n', r.n, 'version', r.version, 'what', r.what, 'state', r.state, 'good', r.good, 'scrap', r.scrap, 'rework', r.rework, 'mended', r.mended, 'why', r.why, 'method', r.method, 'found', r.found, 'hours', r.hours, 'person', r.person, 'setter', r.setter, 'beside', r.beside, 'made', floor(extract(epoch from r.made))::bigint,
      'began', floor(extract(epoch from r.began))::bigint, 'by', r.who, 'at', floor(extract(epoch from r.at))::bigint) order by r.at desc, r.n desc)
    from (select x.*, row_number() over (partition by x.job, x.step order by x.n desc) as nth, row_number() over (order by x.at desc, x.n desc) as k from public.monitor_step_reports x where x.site_id = p_site) r
    where r.nth = 1 or r.k <= 300), '[]');
end $$;
revoke all on function public.monitor_list_steps(uuid) from public, anon;
grant execute on function public.monitor_list_steps(uuid) to authenticated;
