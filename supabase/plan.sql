-- Stock promised to orders, and released plans. Run after records.sql, holds.sql, drawings.sql and stepwork.sql. Safe to re-run. monitor/reserve.mjs keeps the same rules
-- for demos; supabase/tests/plan-same.mjs puts the same requests to both.
--
-- Two orders can't be promised the same stock: the item's row is locked while what is free is worked out and the promise is
-- kept, so of two requests at the same moment the second one waits, then sees what is left. Never counted is "not known",
-- which is never enough. A promise is ended, never deleted; one request sent twice is kept once.
--
-- A plan is released whole or not at all: its version, and every promise it needs, are one transaction. It is a list of work
-- for people. Nothing here reaches a machine. A released version is never changed: a later one follows it, and keeps every
-- step that has begun.
--
-- Members reach both tables only through the functions below; who and when come from the signed-in user.

do $$ begin
  if to_regclass('public.monitor_drawings') is null then raise exception 'run supabase/drawings.sql first, then this file'; end if;
  if to_regclass('public.monitor_step_reports') is null then raise exception 'run supabase/stepwork.sql first, then this file'; end if;
end $$;

create table if not exists public.monitor_plans (
  site_id uuid not null references public.monitor_sites (id) on delete cascade,
  version int not null check (version > 0),
  key     text not null check (key ~ '^[A-Za-z0-9._:-]{1,60}$'),   -- the request's own ID, so a repeat is known as one
  body    jsonb not null check (jsonb_typeof(body -> 'orders') = 'array' and octet_length(body::text) <= 64000),
  who     text not null,
  user_id uuid references auth.users (id) on delete set null,
  at      timestamptz not null default now(),
  primary key (site_id, version)
);
create table if not exists public.monitor_reservations (
  site_id  uuid not null references public.monitor_sites (id) on delete cascade,
  id       text not null check (id ~ '^[A-Za-z0-9._:-]{1,80}$'),
  item     text not null,
  job      text not null check (length(job) between 1 and 80),
  qty      numeric not null check (qty > 0),
  unit     text not null,
  needed   date,
  plan     int,                        -- the version that asked for it; null: a person did
  state    text not null default 'held' check (state in ('held', 'ended')),
  why      text,                       -- why it ended
  who      text not null,
  user_id  uuid references auth.users (id) on delete set null,
  at       timestamptz not null default clock_timestamp(),
  ended_by text,
  ended_at timestamptz,
  primary key (site_id, id)
);
-- One promise of one material to one order, so what the order has used since can be taken off it.
create unique index if not exists monitor_reservations_one on public.monitor_reservations (site_id, item, job) where state = 'held';
alter table public.monitor_plans enable row level security;          -- no policies: reached only through the functions below
alter table public.monitor_reservations enable row level security;
revoke all on public.monitor_plans, public.monitor_reservations from anon, authenticated;

-- ---- What is free ---------------------------------------------------------------------------------------------------
-- In stock: the last count and the moves recorded since it, as levels() in monitor/stock.mjs. null: never counted.
create or replace function public.monitor_stock_on_hand(p_site uuid, p_item text) returns numeric
language sql stable security definer set search_path = '' as $$
  with m as (
    select r.body ->> 'why' as why, case when jsonb_typeof(r.body -> 'qty') = 'number' then (r.body ->> 'qty')::numeric else 0 end as qty,
      floor(extract(epoch from r.at)) as at, case when jsonb_typeof(r.body -> 'seq') = 'number' then (r.body ->> 'seq')::numeric else 0 end as seq
    from public.monitor_records r where r.site_id = p_site and r.kind = 'stock-move' and r.body ->> 'item' = p_item),
  c as (select * from m where why = 'count' order by at desc, seq desc limit 1)
  select round(c.qty + coalesce((select sum(case m.why when 'received' then m.qty when 'used' then -m.qty when 'waste' then -m.qty else 0 end)
    from m where (m.at, m.seq) > (c.at, c.seq)), 0), 2) from c
$$;
revoke all on function public.monitor_stock_on_hand(uuid, text) from public, anon, authenticated;

-- What held promises still keep: each one less what its order has recorded as used since it was made.
create or replace function public.monitor_stock_promised(p_site uuid, p_item text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(greatest(0, v.qty - coalesce((
    select sum((r.body ->> 'qty')::numeric) from public.monitor_records r
     where r.site_id = p_site and r.kind = 'stock-move' and r.body ->> 'item' = p_item and r.body ->> 'why' = 'used' and r.body ->> 'order' = v.job
       and jsonb_typeof(r.body -> 'qty') = 'number' and r.at >= v.at), 0))), 0)
  from public.monitor_reservations v where v.site_id = p_site and v.item = p_item and v.state = 'held'
$$;
revoke all on function public.monitor_stock_promised(uuid, text) from public, anon, authenticated;

-- In stock, less what is promised and what is on quality hold (holds.sql).
create or replace function public.monitor_stock_free(p_site uuid, p_item text) returns numeric
language sql stable security definer set search_path = '' as $$
  select round(h.n - public.monitor_stock_promised(p_site, p_item) - public.monitor_stock_held(p_site, p_item, h.n), 2) from (select public.monitor_stock_on_hand(p_site, p_item) as n) h
$$;
revoke all on function public.monitor_stock_free(uuid, text) from public, anon, authenticated;

-- The site's orders that can still be made: on its list, not marked finished or sent.
create or replace function public.monitor_open_jobs(p_settings jsonb) returns table (id text, name text)
language sql immutable set search_path = '' as $$
  select j ->> 'id', coalesce(j ->> 'name', '') from jsonb_array_elements(case when jsonb_typeof(p_settings -> 'jobs') = 'array' then p_settings -> 'jobs' else '[]' end) j
   where coalesce(j -> 'finished', 'null') = 'null' and coalesce(j -> 'sent', 'null') = 'null'
$$;
revoke all on function public.monitor_open_jobs(jsonb) from public, anon, authenticated;

create or replace function public.monitor_plan_gate(p_site uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
end $$;
revoke all on function public.monitor_plan_gate(uuid) from public, anon, authenticated;

-- ---- Promising stock ------------------------------------------------------------------------------------------------
-- One promise, given or refused with what is free: { state: 'held' or 'ended' } or { state: 'refused', why, free }.
-- The item stays locked until the transaction ends.
create or replace function public.monitor_hold(p_site uuid, p_ask jsonb, p_plan int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id text := p_ask ->> 'id'; v_item text := p_ask ->> 'item'; v_job text := p_ask ->> 'job'; v_unit text := p_ask ->> 'unit';
  v_qty numeric := case when jsonb_typeof(p_ask -> 'qty') = 'number' then round((p_ask ->> 'qty')::numeric, 2) end;
  v_kept jsonb; v_old public.monitor_reservations; v_free numeric; v_held numeric; v_but text; v_name text; v_why text;
begin
  select r.body into v_kept from public.monitor_records r where r.site_id = p_site and r.kind = 'item' and r.id = v_item for update;
  v_name := v_kept ->> 'name';
  select * into v_old from public.monitor_reservations v where v.site_id = p_site and v.id = v_id;
  if found then
    if (v_old.item, v_old.job, v_old.qty, v_old.unit) is distinct from (v_item, v_job, v_qty, v_unit) then
      return jsonb_build_object('state', 'refused', 'why', 'this promise was already made for something else', 'free', null); end if;
    return jsonb_build_object('state', v_old.state);
  end if;
  if v_kept is null then v_why := 'that material is not in the stock list';
  elsif v_qty is null or v_qty <= 0 then v_why := 'say how much, above 0';
  elsif v_unit is distinct from v_kept ->> 'unit' then v_why := format('%s is kept in %s', v_name, v_kept ->> 'unit');
  elsif not exists (select 1 from public.monitor_sites s, public.monitor_open_jobs(s.settings) j where s.id = p_site and j.id = v_job) then v_why := 'that order is no longer open';
  elsif exists (select 1 from public.monitor_reservations v where v.site_id = p_site and v.item = v_item and v.job = v_job and v.state = 'held') then
    v_why := format('that order already has %s promised to it', v_name);
  end if;
  v_free := public.monitor_stock_free(p_site, v_item);
  v_held := public.monitor_stock_held(p_site, v_item, public.monitor_stock_on_hand(p_site, v_item));
  v_but := case when v_held > 0 then format(': %s %s is on hold', trim_scale(v_held), v_kept ->> 'unit') else '' end;
  if v_why is null then
    if v_free is null then v_why := format('%s has not been counted, so none can be promised', v_name);
    elsif v_free <= 0 then v_why := format('no %s is free%s', v_name, v_but);
    elsif v_free < v_qty then v_why := format('only %s %s of %s is free%s', trim_scale(v_free), v_kept ->> 'unit', v_name, v_but);
    end if;
  end if;
  if v_why is not null then return jsonb_build_object('state', 'refused', 'why', v_why, 'free', v_free); end if;
  insert into public.monitor_reservations (site_id, id, item, job, qty, unit, needed, plan, who, user_id)
  values (p_site, v_id, v_item, v_job, v_qty, v_unit, (p_ask ->> 'needed')::date, p_plan, public.monitor_member_name(), auth.uid());
  return jsonb_build_object('state', 'held');
end $$;
revoke all on function public.monitor_hold(uuid, jsonb, int) from public, anon, authenticated;

-- p_ask: { id, job, item, qty, unit, needed }. The site's row is held against a change of its orders meanwhile.
create or replace function public.monitor_reserve(p_site uuid, p_ask jsonb) returns jsonb
language plpgsql security definer set search_path = '' set lock_timeout = '5s' as $$
begin
  perform public.monitor_plan_gate(p_site);
  if (select count(*) from public.monitor_reservations v where v.site_id = p_site and v.at > now() - interval '1 minute') >= 300 then
    raise exception 'too many changes at once: try again shortly' using errcode = '54000'; end if;
  perform 1 from public.monitor_sites s where s.id = p_site for share;
  return public.monitor_hold(p_site, p_ask, null);
exception when lock_not_available then
  raise exception 'the stock list did not answer, so nothing was promised: try again' using errcode = '55P03';
end $$;
revoke all on function public.monitor_reserve(uuid, jsonb) from public, anon;
grant execute on function public.monitor_reserve(uuid, jsonb) to authenticated;

-- Takes a promise back. Taking it back twice is the same as once.
create or replace function public.monitor_end_reservation(p_site uuid, p_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_plan_gate(p_site);
  update public.monitor_reservations v set state = 'ended', why = 'Taken back', ended_by = public.monitor_member_name(), ended_at = clock_timestamp()
   where v.site_id = p_site and v.id = p_id and v.state = 'held';
  if not found and not exists (select 1 from public.monitor_reservations v where v.site_id = p_site and v.id = p_id) then
    raise exception 'no such promise' using errcode = '22023'; end if;
end $$;
revoke all on function public.monitor_end_reservation(uuid, text) from public, anon;
grant execute on function public.monitor_end_reservation(uuid, text) to authenticated;

-- An order removed, or marked finished or sent, keeps no stock. In the same transaction, whoever saves the order.
create or replace function public.monitor_jobs_free_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.monitor_reservations v set state = 'ended', ended_at = clock_timestamp(), ended_by = case when auth.uid() is null then 'Halberd' else public.monitor_member_name() end,
    why = coalesce((select case when coalesce(j -> 'sent', 'null') <> 'null' then 'The order was marked sent' else 'The order was marked finished' end
      from jsonb_array_elements(case when jsonb_typeof(new.settings -> 'jobs') = 'array' then new.settings -> 'jobs' else '[]' end) j where j ->> 'id' = v.job limit 1), 'The order was removed')
   where v.site_id = new.id and v.state = 'held' and v.job not in (select j.id from public.monitor_open_jobs(new.settings) j where j.id is not null);
  return null;
end $$;
revoke all on function public.monitor_jobs_free_stock() from public, anon, authenticated;
drop trigger if exists monitor_jobs_free_stock on public.monitor_sites;
create trigger monitor_jobs_free_stock after update of settings on public.monitor_sites
  for each row when (old.settings -> 'jobs' is distinct from new.settings -> 'jobs') execute function public.monitor_jobs_free_stock();

-- ---- Releasing a plan -----------------------------------------------------------------------------------------------
-- p_plan: { orders: [{ job, name, cell, place, from, begun, was: [{ cell, from }], … }] }. p_asks: the promises it needs, each as
-- in monitor_reserve. Its out: the open orders a person left out, by ID, so they are not taken for new ones. p_key: the request's own ID: sent again, it gives the answer it gave before.
create or replace function public.monitor_release_plan(p_site uuid, p_version int, p_key text, p_plan jsonb, p_asks jsonb) returns jsonb
language plpgsql security definer set search_path = '' set lock_timeout = '5s' as $$
declare v_last public.monitor_plans; v_new public.monitor_plans; v_orders jsonb; v_ask jsonb; v_said jsonb; v_bad text; v_who text := public.monitor_member_name();
begin
  perform public.monitor_plan_gate(p_site);
  perform 1 from public.monitor_sites s where s.id = p_site for no key update;   -- one release at a time, and no order changes meanwhile
  select * into v_new from public.monitor_plans p where p.site_id = p_site and p.key = p_key;
  if found then return jsonb_build_object('version', v_new.version, 'by', v_new.who, 'at', extract(epoch from v_new.at)::bigint); end if;
  select * into v_last from public.monitor_plans p where p.site_id = p_site order by p.version desc limit 1;
  if p_version is distinct from coalesce(v_last.version, 0) + 1 then
    if v_last.version is null then raise exception 'no plan has been released yet' using errcode = '40001'; end if;
    raise exception 'version % was released by %', v_last.version, v_last.who using errcode = '40001';
  end if;
  v_orders := case when jsonb_typeof(p_plan -> 'orders') = 'array' then p_plan -> 'orders' else '[]' end;
  if jsonb_array_length(v_orders) not between 1 and 30 then raise exception 'a plan needs at least one order' using errcode = '22023'; end if;
  if (select count(distinct o ->> 'job') from jsonb_array_elements(v_orders) o) <> jsonb_array_length(v_orders) then
    raise exception 'an order is in the plan twice' using errcode = '22023'; end if;
  select o ->> 'name' into v_bad from public.monitor_sites s, jsonb_array_elements(v_orders) with ordinality x(o, n)
   where s.id = p_site and not exists (select 1 from public.monitor_open_jobs(s.settings) j where j.id = o ->> 'job') order by n limit 1;
  if found then raise exception '% is no longer open', v_bad using errcode = '22023'; end if;
  -- What the last version says has begun, and is still open, stays where and when it was.
  select format('%s has begun at %s, so that step stays in the plan', b ->> 'name', b ->> 'place') into v_bad
    from public.monitor_sites s, jsonb_array_elements(coalesce(v_last.body -> 'orders', '[]')) with ordinality x(b, n)
   where s.id = p_site and b -> 'begun' = 'true' and exists (select 1 from public.monitor_open_jobs(s.settings) j where j.id = b ->> 'job')
     and not exists (select 1 from jsonb_array_elements(v_orders) o where o ->> 'job' = b ->> 'job' and (
       o -> 'begun' = 'true' and o -> 'cell' = b -> 'cell' and o -> 'from' = b -> 'from'
       or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(o -> 'was') = 'array' then o -> 'was' else '[]' end) w where w -> 'cell' = b -> 'cell' and w -> 'from' = b -> 'from')))
   order by n limit 1;
  if found then raise exception '%', v_bad using errcode = '22023'; end if;
  -- A step with work reported at it stays as it was; the steps after it may change.
  select format('%s has work reported at step %s, so that step stays in the plan', b ->> 'name', k) into v_bad
    from public.monitor_sites s, jsonb_array_elements(coalesce(v_last.body -> 'orders', '[]')) with ordinality x(b, n), jsonb_array_elements(case when jsonb_typeof(b -> 'steps') = 'array' then b -> 'steps' else '[]' end) with ordinality y(t, k)
   where s.id = p_site and exists (select 1 from public.monitor_open_jobs(s.settings) j where j.id = b ->> 'job') and exists (select 1 from public.monitor_step_reports r where r.site_id = p_site and r.job = b ->> 'job' and r.step = k)
     and not exists (select 1 from jsonb_array_elements(v_orders) o where o ->> 'job' = b ->> 'job' and o -> 'steps' -> (k - 1)::int = t)
   order by n, k limit 1;
  if found then raise exception '%', v_bad using errcode = '22023'; end if;
  -- A drawing the plan names is the approved revision, and stays it until this is saved.
  perform 1 from public.monitor_drawings d where d.site_id = p_site and d.id in (select r ->> 'drawing' from jsonb_array_elements(v_orders) o, jsonb_array_elements(case when jsonb_typeof(o -> 'drawings') = 'array' then o -> 'drawings' else '[]' end) r) order by d.id for share;
  select r ->> 'label' into v_bad from jsonb_array_elements(v_orders) with ordinality x(o, n), jsonb_array_elements(case when jsonb_typeof(o -> 'drawings') = 'array' then o -> 'drawings' else '[]' end) with ordinality y(r, k)
   where not exists (select 1 from public.monitor_drawing_revisions v where v.site_id = p_site and v.drawing = r ->> 'drawing' and to_jsonb(v.n) = r -> 'n' and v.state = 'approved') order by n, k limit 1;
  if found then raise exception '% is no longer the approved revision, so nothing was released', v_bad using errcode = '22023'; end if;
  p_asks := case when jsonb_typeof(p_asks) = 'array' then p_asks else '[]' end;
  if exists (select 1 from jsonb_array_elements(p_asks) a where not exists (select 1 from jsonb_array_elements(v_orders) o where o ->> 'job' = a ->> 'job')) then
    raise exception 'that material is for an order that is not in the plan' using errcode = '22023'; end if;
  -- Every item in one order, so two releases can never wait for each other.
  perform 1 from public.monitor_records r where r.site_id = p_site and r.kind = 'item' and r.id in (select a ->> 'item' from jsonb_array_elements(p_asks) a) order by r.id for update;
  update public.monitor_reservations v set state = 'ended', why = format('Replaced by version %s of the plan', p_version), ended_by = v_who, ended_at = clock_timestamp()
   where v.site_id = p_site and v.state = 'held' and (v.plan is not null or exists (select 1 from jsonb_array_elements(p_asks) a where a ->> 'job' = v.job and a ->> 'item' = v.item));
  for v_ask in select a from jsonb_array_elements(p_asks) with ordinality x(a, n) order by n loop
    v_said := public.monitor_hold(p_site, v_ask, p_version);
    if v_said ->> 'state' <> 'held' then raise exception '%, so nothing was released', coalesce(v_said ->> 'why', 'a promise in this plan was made before') using errcode = '22023'; end if;
  end loop;
  insert into public.monitor_plans (site_id, version, key, body, who, user_id) values (p_site, p_version, p_key, jsonb_build_object('orders', v_orders, 'out', case when jsonb_typeof(p_plan -> 'out') = 'array' then p_plan -> 'out' else '[]' end), v_who, auth.uid()) returning * into v_new;
  return jsonb_build_object('version', v_new.version, 'by', v_new.who, 'at', extract(epoch from v_new.at)::bigint);
exception when lock_not_available then
  raise exception 'the stock list did not answer, so nothing was released: try again' using errcode = '55P03';
end $$;
revoke all on function public.monitor_release_plan(uuid, int, text, jsonb, jsonb) from public, anon;
grant execute on function public.monitor_release_plan(uuid, int, text, jsonb, jsonb) to authenticated;

-- The last 10 versions, newest first, every promise still held and the last 300 that ended.
create or replace function public.monitor_list_plan(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.monitor_plan_gate(p_site);
  return jsonb_build_object(
    'plans', coalesce((select jsonb_agg(jsonb_build_object('version', p.version, 'key', p.key, 'orders', p.body -> 'orders', 'out', p.body -> 'out', 'by', p.who, 'at', extract(epoch from p.at)::bigint) order by p.version desc)
      from (select * from public.monitor_plans x where x.site_id = p_site order by x.version desc limit 10) p), '[]'),
    'reservations', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'item', v.item, 'job', v.job, 'qty', v.qty, 'unit', v.unit, 'needed', v.needed, 'plan', v.plan, 'state', v.state,
        'why', v.why, 'by', v.who, 'at', floor(extract(epoch from v.at))::bigint, 'seq', floor(extract(epoch from v.at) * 1000)::bigint, 'endedBy', v.ended_by, 'endedAt', floor(extract(epoch from v.ended_at))::bigint) order by v.at desc, v.id)
      from (select *, row_number() over (partition by x.state order by coalesce(x.ended_at, x.at) desc) as n from public.monitor_reservations x where x.site_id = p_site) v
      where v.state = 'held' or v.n <= 300), '[]'));
end $$;
revoke all on function public.monitor_list_plan(uuid) from public, anon;
grant execute on function public.monitor_list_plan(uuid) to authenticated;
