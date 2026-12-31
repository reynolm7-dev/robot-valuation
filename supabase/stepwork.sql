-- What people report at each step of an order in the released plan. Run after records.sql and holds.sql, and before plan.sql. Safe to re-run.
-- monitor/stepwork.mjs keeps the same rules for demos; supabase/tests/stepwork-same.mjs puts the same requests to both.
--
-- A report is added, never changed or deleted: the newest one at a step says where it stands, with the totals so far. It names the
-- plan version and the last report its sender saw, so work to an old plan, or over someone else's report, is refused. No step takes
-- more good parts than the step before has given. One request sent twice is kept once.
--
-- What a person reports is not what a cell counted, and nothing here marks an order finished or reaches a machine.

do $$ begin
  if to_regprocedure('public.monitor_order_hold(uuid, text)') is null then raise exception 'run supabase/holds.sql first, then this file'; end if;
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
create index if not exists monitor_step_reports_at on public.monitor_step_reports (site_id, at desc);
alter table public.monitor_step_reports enable row level security;     -- no policies: reached only through the functions below
revoke all on public.monitor_step_reports from anon, authenticated;

-- p_ask: { id, job, step, version, n, what, good, scrap, why }. The site's row is held, so a release and every other report wait.
create or replace function public.monitor_report_step(p_site uuid, p_ask jsonb) returns void
language plpgsql security definer set search_path = '' set lock_timeout = '5s' as $$
declare
  v_job text := p_ask ->> 'job'; v_what text := p_ask ->> 'what'; v_why text := case when jsonb_typeof(p_ask -> 'why') = 'string' then regexp_replace(p_ask ->> 'why', '^\s+|\s+$', '', 'g') else '' end;
  v_step int := case when jsonb_typeof(p_ask -> 'step') = 'number' and (p_ask ->> 'step')::numeric between 1 and 100 and (p_ask ->> 'step')::numeric % 1 = 0 then (p_ask ->> 'step')::numeric::int end;
  v_good int := case when jsonb_typeof(p_ask -> 'good') = 'number' and (p_ask ->> 'good')::numeric between 0 and 1000000 and (p_ask ->> 'good')::numeric % 1 = 0 then (p_ask ->> 'good')::numeric::int end;
  v_scrap int := case when jsonb_typeof(p_ask -> 'scrap') = 'number' and (p_ask ->> 'scrap')::numeric between 0 and 1000000 and (p_ask ->> 'scrap')::numeric % 1 = 0 then (p_ask ->> 'scrap')::numeric::int end;
  v_kept public.monitor_step_reports; v_now public.monitor_step_reports; v_before public.monitor_step_reports; v_after public.monitor_step_reports; v_version int; v_orders jsonb; v_order jsonb; v_no text; v_left int;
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
  if v_what is null or v_what not in ('start', 'count', 'block', 'clear', 'done', 'reopen') then raise exception 'that is not something a step can be told' using errcode = '22023'; end if;
  v_no := case when v_what <> 'block' then public.monitor_order_hold(p_site, v_job) end;
  if v_no is not null then raise exception '% is %. Only a stop can be reported until the hold is cleared', v_order ->> 'name', v_no using errcode = '22023'; end if;

  select * into v_now from public.monitor_step_reports r where r.site_id = p_site and r.job = v_job and r.step = v_step order by r.n desc limit 1;
  if not found then v_now.n := 0; v_now.state := 'waiting'; v_now.good := 0; v_now.scrap := 0; end if;
  if p_ask -> 'n' is distinct from to_jsonb(v_now.n) then
    if v_now.n = 0 then raise exception 'nothing is reported on this step yet: look at it again' using errcode = '40001'; end if;
    raise exception 'there is a newer report on this step, by %: look at it again', v_now.who using errcode = '40001'; end if;
  select * into v_before from public.monitor_step_reports r where r.site_id = p_site and r.job = v_job and r.step = v_step - 1 order by r.n desc limit 1;
  select * into v_after from public.monitor_step_reports r where r.site_id = p_site and r.job = v_job and r.step = v_step + 1 order by r.n desc limit 1;

  if v_what = 'reopen' then
    if v_now.state <> 'done' then v_no := 'this step is not finished';
    elsif v_after.state = 'done' then v_no := format('step %s is finished: open that one again first', v_step + 1); end if;
    v_now.state := 'going';
  elsif v_now.state = 'done' then v_no := 'this step is finished: open it again to change it';
  elsif v_what = 'start' then
    if v_now.began is not null then v_no := 'this step has already begun';
    elsif v_now.state = 'blocked' then v_no := 'clear what is stopping it first';
    elsif v_step > 1 and coalesce(v_before.good, 0) = 0 then v_no := format('nothing good has come from step %s yet', v_step - 1); end if;
    v_now.state := 'going'; v_now.began := clock_timestamp();
  elsif v_what = 'count' then
    if v_now.began is null then v_no := 'start this step first';
    elsif v_good is null or v_scrap is null then v_no := 'say how many are good and how many are scrap, as whole numbers';
    elsif (v_good, v_scrap) = (v_now.good, v_now.scrap) then v_no := 'those are the figures already kept';
    elsif v_step > 1 and v_good + v_scrap > coalesce(v_before.good, 0) then v_no := format('only %s good have come from step %s', coalesce(v_before.good, 0), v_step - 1);
    elsif v_after.good + v_after.scrap > v_good then v_no := format('step %s has already taken %s', v_step + 1, v_after.good + v_after.scrap); end if;
    v_now.good := v_good; v_now.scrap := v_scrap;
  elsif v_what = 'block' then
    if v_now.state = 'blocked' then v_no := 'this step is already stopped';
    elsif length(v_why) not between 1 and 200 then v_no := 'say what is stopping it, in up to 200 characters'; end if;
    v_now.state := 'blocked'; v_now.why := v_why;
  elsif v_what = 'clear' then
    if v_now.state <> 'blocked' then v_no := 'this step is not stopped'; end if;
    v_now.state := case when v_now.began is null then 'waiting' else 'going' end; v_now.why := null;
  else
    v_left := case when v_step > 1 then coalesce(v_before.good, 0) - v_now.good - v_now.scrap else 0 end;
    if v_now.began is null then v_no := 'start this step first';
    elsif v_now.state = 'blocked' then v_no := 'clear what is stopping it first';
    elsif v_now.good + v_now.scrap = 0 then v_no := 'say how many were made first';
    elsif v_step > 1 and v_before.state is distinct from 'done' then v_no := format('step %s is not finished', v_step - 1);
    elsif v_left > 0 then v_no := format('%s %s still waiting at this step', v_left, case v_left when 1 then 'is' else 'are' end); end if;
    v_now.state := 'done';
  end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  insert into public.monitor_step_reports (site_id, id, job, step, n, version, what, state, good, scrap, why, began, who, user_id)
  values (p_site, p_ask ->> 'id', v_job, v_step, v_now.n + 1, v_version, v_what, v_now.state, v_now.good, v_now.scrap, v_now.why, v_now.began, public.monitor_member_name(), auth.uid());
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
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'job', r.job, 'step', r.step, 'n', r.n, 'version', r.version, 'what', r.what, 'state', r.state, 'good', r.good, 'scrap', r.scrap, 'why', r.why,
      'began', floor(extract(epoch from r.began))::bigint, 'by', r.who, 'at', floor(extract(epoch from r.at))::bigint) order by r.at desc, r.n desc)
    from (select x.*, row_number() over (partition by x.job, x.step order by x.n desc) as nth, row_number() over (order by x.at desc, x.n desc) as k from public.monitor_step_reports x where x.site_id = p_site) r
    where r.nth = 1 or r.k <= 300), '[]');
end $$;
revoke all on function public.monitor_list_steps(uuid) from public, anon;
grant execute on function public.monitor_list_steps(uuid) to authenticated;
