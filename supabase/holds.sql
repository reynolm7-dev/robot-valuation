-- Quality holds that stop work. Run after records.sql and before stepwork.sql and plan.sql. Safe to re-run. monitor/holds.mjs keeps the
-- same rules for demos; supabase/tests/holds-same.mjs puts the same requests to both.
--
-- A hold is a record of kind 'hold', about an order, a batch or a stock item. While it is open: the order it is about, or any order with
-- a check that names the batch, takes no report but a stop and can't be marked sent; the stock it is about is never free to promise.
-- It is put on with a reason, and cleared once, with a reason and what shows it can be. Who and when come from the signed-in user. It
-- is never changed otherwise and never removed, and a check that ties an order to a batch on hold stays until the hold is cleared.
--
-- Saving a hold, or a check that names a batch, holds the site's row. Reports, promises and the list of orders hold it too, so of two at
-- the same moment the second sees what the first did. It is a rule for people using Halberd: it locks no machine and no door.

do $$ begin
  if to_regclass('public.monitor_records') is null then raise exception 'run supabase/records.sql first, then this file'; end if;
end $$;

-- As key() and text() in monitor/holds.mjs: spaces at the ends, and capitals, make no other batch.
create or replace function public.monitor_trim(p text) returns text
language sql immutable set search_path = '' as $$ select coalesce(regexp_replace(p, '^\s+|\s+$', '', 'g'), '') $$;
revoke all on function public.monitor_trim(text) from public, anon, authenticated;

-- The batch a hold is about, to compare; '' when it is about something else.
create or replace function public.monitor_hold_batch(p_about text) returns text
language sql immutable set search_path = '' as $$ select case when p_about like 'batch:%' then lower(public.monitor_trim(substr(p_about, 7))) else '' end $$;
revoke all on function public.monitor_hold_batch(text) from public, anon, authenticated;

-- What stops an order, in words that follow its name; null when nothing does.
create or replace function public.monitor_order_hold(p_site uuid, p_job text) returns text
language sql stable security definer set search_path = '' as $$
  select format('on quality hold%s: %s', case when h.body ->> 'about' like 'batch:%' then ', batch ' || substr(h.body ->> 'about', 7) else '' end, regexp_replace(h.body ->> 'why', '\.$', ''))
  from public.monitor_records h
  where h.site_id = p_site and h.kind = 'hold' and h.body -> 'open' = 'true'
    and (h.body ->> 'about' = 'order:' || p_job or public.monitor_hold_batch(h.body ->> 'about') <> '' and exists (
      select 1 from public.monitor_records i where i.site_id = p_site and i.kind = 'inspection' and i.body ->> 'order' = p_job
        and lower(public.monitor_trim(i.body ->> 'batch')) = public.monitor_hold_batch(h.body ->> 'about')))
  order by h.body ->> 'about' like 'batch:%', h.id collate "C" limit 1
$$;
revoke all on function public.monitor_order_hold(uuid, text) from public, anon, authenticated;

-- How much of an item is on hold, never more than is in stock. A batch: all that ever came of it. null: something is, and the item was
-- never counted.
create or replace function public.monitor_stock_held(p_site uuid, p_item text, p_on_hand numeric) returns numeric
language sql stable security definer set search_path = '' as $$
  with h as (select r.body from public.monitor_records r where r.site_id = p_site and r.kind = 'hold' and r.body -> 'open' = 'true'),
  own as (select case when jsonb_typeof(h.body -> 'qty') = 'number' then (h.body ->> 'qty')::numeric end as qty from h where h.body ->> 'about' = 'item:' || p_item),
  came as (select case when jsonb_typeof(m.body -> 'qty') = 'number' then (m.body ->> 'qty')::numeric else 0 end as qty from public.monitor_records m
    where m.site_id = p_site and m.kind = 'stock-move' and m.body ->> 'item' = p_item and m.body ->> 'why' = 'received' and public.monitor_trim(m.body ->> 'batch') <> ''
      and lower(public.monitor_trim(m.body ->> 'batch')) in (select public.monitor_hold_batch(h.body ->> 'about') from h))
  select case when not exists (select 1 from own) and not exists (select 1 from came) then 0
    when p_on_hand is null then null
    when exists (select 1 from own where qty is null) then greatest(0, p_on_hand)
    else greatest(0, least(p_on_hand, round(coalesce((select sum(qty) from own), 0) + coalesce((select sum(qty) from came), 0), 2))) end
$$;
revoke all on function public.monitor_stock_held(uuid, text, numeric) from public, anon, authenticated;

-- ---- How a hold, and a check, are kept --------------------------------------------------------------------------------
create or replace function public.monitor_guard_holds() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_site uuid := case when tg_op = 'DELETE' then old.site_id else new.site_id end; v_kind text := case when tg_op = 'DELETE' then old.kind else new.kind end;
  v_now bigint := floor(extract(epoch from clock_timestamp())); v_who text; v_about text; v_no text;
begin
  if v_kind = 'inspection' and public.monitor_trim(case when tg_op = 'INSERT' then '' else old.body ->> 'batch' end) = ''
    and public.monitor_trim(case when tg_op = 'DELETE' then '' else new.body ->> 'batch' end) = '' then
    return case when tg_op = 'DELETE' then old else new end; end if;
  perform 1 from public.monitor_sites s where s.id = v_site for no key update;
  if not found then return case when tg_op = 'DELETE' then old else new end; end if;   -- the site itself is being removed

  if v_kind = 'inspection' then
    if tg_op <> 'INSERT' and public.monitor_trim(old.body ->> 'batch') <> ''
      and (tg_op = 'DELETE' or lower(public.monitor_trim(new.body ->> 'batch')) <> lower(public.monitor_trim(old.body ->> 'batch')) or new.body ->> 'order' is distinct from old.body ->> 'order')
      and exists (select 1 from public.monitor_records h where h.site_id = v_site and h.kind = 'hold' and h.body -> 'open' = 'true'
        and public.monitor_hold_batch(h.body ->> 'about') = lower(public.monitor_trim(old.body ->> 'batch'))) then
      raise exception 'batch % is on hold: clear the hold before taking this check off it', public.monitor_trim(old.body ->> 'batch') using errcode = '22023'; end if;
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then raise exception 'a hold can not be removed: clear it' using errcode = '42501'; end if;
  v_who := case when auth.uid() is null then 'Halberd' else public.monitor_member_name() end;
  if tg_op = 'INSERT' then
    v_about := (regexp_match(new.body ->> 'about', '^(?:order|batch|item):(.*)$'))[1];
    if length(public.monitor_trim(v_about)) not between 1 and 80 then v_no := 'say what is on hold';
    elsif jsonb_typeof(new.body -> 'why') is distinct from 'string' or length(public.monitor_trim(new.body ->> 'why')) not between 1 and 200 then v_no := 'say why it is on hold, in up to 200 characters';
    elsif coalesce(new.body -> 'qty', 'null') <> 'null' and (new.body ->> 'about' not like 'item:%' or jsonb_typeof(new.body -> 'qty') <> 'number' or (new.body ->> 'qty')::numeric <= 0) then v_no := 'say how much is on hold, above 0';
    elsif new.body -> 'open' is distinct from 'true' then v_no := 'a new hold is open until someone clears it'; end if;
    if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
    new.body := jsonb_build_object('about', new.body ->> 'about', 'why', public.monitor_trim(new.body ->> 'why'), 'open', true, 'clearedBy', null, 'heldBy', v_who, 'heldAt', v_now)
      || case when jsonb_typeof(new.body -> 'qty') = 'number' then jsonb_build_object('qty', round((new.body ->> 'qty')::numeric, 2)) else '{}' end;
    return new;
  end if;
  if old.body -> 'open' is distinct from 'true' then v_no := 'this hold was cleared already';
  elsif new.body -> 'open' is distinct from 'false' then v_no := 'a hold can only be cleared, not changed';
  elsif jsonb_typeof(new.body -> 'clearedWhy') is distinct from 'string' or length(public.monitor_trim(new.body ->> 'clearedWhy')) not between 1 and 200 then v_no := 'say why it can be cleared, in up to 200 characters';
  elsif jsonb_typeof(new.body -> 'evidence') is distinct from 'string' or length(public.monitor_trim(new.body ->> 'evidence')) not between 1 and 300 then v_no := 'say what shows it can be cleared, in up to 300 characters'; end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  -- What was held, why, by whom and when stay as they were kept.
  new.body := old.body || jsonb_build_object('open', false, 'clearedBy', v_who, 'clearedWhy', public.monitor_trim(new.body ->> 'clearedWhy'), 'evidence', public.monitor_trim(new.body ->> 'evidence'), 'clearedAt', v_now);
  return new;
end $$;
revoke all on function public.monitor_guard_holds() from public, anon, authenticated;
drop trigger if exists monitor_guard_holds_kept on public.monitor_records;
create trigger monitor_guard_holds_kept before insert or update on public.monitor_records
  for each row when (new.kind in ('hold', 'inspection')) execute function public.monitor_guard_holds();
drop trigger if exists monitor_guard_holds_removed on public.monitor_records;
create trigger monitor_guard_holds_removed before delete on public.monitor_records
  for each row when (old.kind in ('hold', 'inspection')) execute function public.monitor_guard_holds();

-- ---- Marking an order sent ----------------------------------------------------------------------------------------------
-- The orders are saved with the site's settings, whole: only one newly marked sent is looked at, so other settings still save.
create or replace function public.monitor_guard_sent() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_hold text;
begin
  select coalesce(j ->> 'name', 'This order'), h.hold into v_name, v_hold
    from jsonb_array_elements(case when jsonb_typeof(new.settings -> 'jobs') = 'array' then new.settings -> 'jobs' else '[]' end) j
    cross join lateral (select public.monitor_order_hold(new.id, j ->> 'id') as hold) h
   where coalesce(j -> 'sent', 'null') <> 'null' and h.hold is not null and not exists (
     select 1 from jsonb_array_elements(case when jsonb_typeof(old.settings -> 'jobs') = 'array' then old.settings -> 'jobs' else '[]' end) o
      where o ->> 'id' = j ->> 'id' and coalesce(o -> 'sent', 'null') <> 'null') limit 1;
  if found then raise exception '% is %. It can not be marked as sent until the hold is cleared', v_name, v_hold using errcode = '22023'; end if;
  return new;
end $$;
revoke all on function public.monitor_guard_sent() from public, anon, authenticated;
drop trigger if exists monitor_guard_sent on public.monitor_sites;
create trigger monitor_guard_sent before update of settings on public.monitor_sites
  for each row when (old.settings -> 'jobs' is distinct from new.settings -> 'jobs') execute function public.monitor_guard_sent();
