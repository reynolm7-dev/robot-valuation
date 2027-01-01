-- Buying: suppliers somebody approved, quotes, orders whose every version is kept, and goods that are checked before they are stock. Run
-- after team.sql and quotes.sql. Safe to re-run; undo-buying.sql is the way back. monitor/buying.mjs and monitor/goods-in.mjs keep the same
-- rules for demos; supabase/tests/buying-same.mjs puts the same requests to both.
--
-- They are records (records.sql) of the kinds supplier, offer, purchase and receipt. What arrived, what passed its check and what became of
-- the rest is written by monitor_goods alone, whole or not at all: the delivery, the order, the stock move and the price paid. So stock goes
-- up only through a count or a passed check. A change to any of them holds the site's row, after the record's own, so of two people at the
-- same moment the second sees what the first did. Nothing here is sent to a supplier.

do $$ begin
  if to_regprocedure('public.monitor_role(uuid)') is null then raise exception 'run supabase/team.sql first, then this file'; end if;
end $$;

create or replace function public.monitor_buy_num(p jsonb) returns numeric
language sql immutable set search_path = '' as $$ select case when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric else 0 end $$;
revoke all on function public.monitor_buy_num(jsonb) from public, anon, authenticated;

-- Nothing given: null, missing or empty.
create or replace function public.monitor_buy_none(p jsonb) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(p, 'null') in ('null', '""') $$;
revoke all on function public.monitor_buy_none(jsonb) from public, anon, authenticated;

-- A number, and above p_over (or p_over itself when p_or is true).
create or replace function public.monitor_buy_over(p jsonb, p_over numeric, p_or boolean default false) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(case when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric > p_over or p_or and (p #>> '{}')::numeric = p_over end, false) $$;
revoke all on function public.monitor_buy_over(jsonb, numeric, boolean) from public, anon, authenticated;

-- Text that says something, in up to p_most characters.
create or replace function public.monitor_buy_said(p jsonb, p_most int) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(jsonb_typeof(p) = 'string' and length(public.monitor_trim(p #>> '{}')) between 1 and p_most, false) $$;
revoke all on function public.monitor_buy_said(jsonb, int) from public, anon, authenticated;

-- Why an order can't go to this supplier today; null when it can.
create or replace function public.monitor_supplier_no(p_site uuid, p_name text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; v_name text := public.monitor_trim(p_name);
begin
  if v_name = '' then return 'name the supplier first'; end if;
  select r.body into v from public.monitor_records r where r.site_id = p_site and r.kind = 'supplier' and lower(public.monitor_trim(r.body ->> 'name')) = lower(v_name) limit 1;
  v_name := coalesce(public.monitor_trim(v ->> 'name'), v_name);
  if v ->> 'state' = 'stopped' then return format('%s is stopped: %s', v_name, regexp_replace(public.monitor_trim(v ->> 'why'), '\.$', '')); end if;
  if coalesce(v ->> 'state', '') = '' then return format('%s is not an approved supplier', case when v is null then public.monitor_trim(p_name) else v_name end); end if;
  if v ->> 'until' < public.monitor_quote_today(p_site) then return format('the approval of %s ran out on %s', v_name, v ->> 'until'); end if;
  return null;
end $$;
revoke all on function public.monitor_supplier_no(uuid, text) from public, anon, authenticated;

-- What has come of an order, good or not, and what never will.
create or replace function public.monitor_buy_come(p jsonb) returns numeric
language sql immutable set search_path = '' as $$ select trim_scale(round(public.monitor_buy_num(p -> 'received') + public.monitor_buy_num(p -> 'waiting') + public.monitor_buy_num(p -> 'aside') + public.monitor_buy_num(p -> 'less'), 2)) $$;
revoke all on function public.monitor_buy_come(jsonb) from public, anon, authenticated;

-- Nothing more to come and nothing to decide: the order is over.
create or replace function public.monitor_buy_state(p jsonb) returns text
language sql immutable set search_path = '' as $$
  select case when p ->> 'state' = 'ordered' and public.monitor_buy_come(p) >= public.monitor_buy_num(p -> 'qty') and public.monitor_buy_num(p -> 'waiting') = 0 and public.monitor_buy_num(p -> 'aside') = 0
    then case when public.monitor_buy_num(p -> 'received') > 0 then 'received' else 'cancelled' end else p ->> 'state' end
$$;
revoke all on function public.monitor_buy_state(jsonb) from public, anon, authenticated;

-- ---- How a supplier is kept ------------------------------------------------------------------------------------------
create or replace function public.monitor_keep_supplier(p_site uuid, p_id text, was jsonb, now_ jsonb, p_who text, p_at bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_no text; v_other text; v_old boolean; v jsonb; f text;
begin
  if not public.monitor_buy_said(now_ -> 'name', 60) then v_no := 'give the supplier a name, in up to 60 characters';
  elsif was is not null and lower(public.monitor_trim(was ->> 'name')) <> lower(public.monitor_trim(now_ ->> 'name')) then v_no := 'a supplier’s name can not be changed: add the new one';
  elsif was is null then
    select public.monitor_trim(r.body ->> 'name') into v_other from public.monitor_records r
      where r.site_id = p_site and r.kind = 'supplier' and r.id <> p_id and lower(public.monitor_trim(r.body ->> 'name')) = lower(public.monitor_trim(now_ ->> 'name')) limit 1;
    if found then v_no := v_other || ' is on the list already'; end if;
  end if;
  v_old := true;
  foreach f in array array['state', 'why', 'evidence', 'conditions', 'until'] loop
    v_old := v_old and case when jsonb_typeof(was -> f) = 'string' then public.monitor_trim(was ->> f) else '' end = case when jsonb_typeof(now_ -> f) = 'string' then public.monitor_trim(now_ ->> f) else '' end; end loop;
  if v_no is null and not v_old then
    if coalesce(now_ ->> 'state', '') not in ('approved', 'conditions', 'stopped') then v_no := 'a supplier is approved, approved with conditions or stopped';
    elsif not public.monitor_buy_said(now_ -> 'why', 200) then v_no := 'say why, in up to 200 characters';
    elsif now_ ->> 'state' <> 'stopped' then
      if not public.monitor_buy_said(now_ -> 'evidence', 300) then v_no := 'say what the approval rests on, in up to 300 characters';
      elsif now_ ->> 'state' = 'conditions' and not public.monitor_buy_said(now_ -> 'conditions', 300) then v_no := 'say what the conditions are, in up to 300 characters';
      elsif public.monitor_quote_date(now_ ->> 'until') is null then v_no := 'give the day the approval ends';
      elsif now_ ->> 'until' < public.monitor_quote_today(p_site) then v_no := 'the approval has to end today or later'; end if;
    end if;
  end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  v := jsonb_build_object('name', public.monitor_trim(coalesce(was ->> 'name', now_ ->> 'name')), 'note', case when jsonb_typeof(now_ -> 'note') = 'string' then public.monitor_trim(now_ ->> 'note') else '' end);
  if coalesce(now_ ->> 'state', '') = '' then return v; end if;
  v := v || jsonb_build_object('state', now_ ->> 'state', 'why', public.monitor_trim(now_ ->> 'why'));
  if now_ ->> 'state' <> 'stopped' then v := v || jsonb_build_object('evidence', public.monitor_trim(now_ ->> 'evidence'), 'until', now_ ->> 'until'); end if;
  if now_ ->> 'state' = 'conditions' then v := v || jsonb_build_object('conditions', public.monitor_trim(now_ ->> 'conditions')); end if;
  return v || case when v_old then jsonb_build_object('saidBy', was -> 'saidBy', 'saidAt', was -> 'saidAt') else jsonb_build_object('saidBy', p_who, 'saidAt', p_at) end;
end $$;
revoke all on function public.monitor_keep_supplier(uuid, text, jsonb, jsonb, text, bigint) from public, anon, authenticated;

-- ---- How an order is kept --------------------------------------------------------------------------------------------
create or replace function public.monitor_keep_purchase(p_site uuid, was jsonb, now_ jsonb, p_who text, p_at bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_no text; v_moved boolean; v jsonb; v_to text := coalesce(now_ ->> 'state', ''); v_from text := was ->> 'state'; f text;
  c_came constant text[] := array['received', 'waiting', 'aside', 'less'];
  c_kept constant text[] := array['askedBy', 'askedAt', 'approvedBy', 'approvedAt', 'orderedBy', 'orderedAt', 'version', 'versions', 'promised', 'receivedOn', 'received', 'waiting', 'aside', 'less'];
begin
  v_moved := (coalesce(was -> 'qty', 'null'), coalesce(was -> 'cost', 'null'), coalesce(was -> 'delivery', 'null'), lower(public.monitor_trim(was ->> 'supplier')))
    is distinct from (coalesce(now_ -> 'qty', 'null'), coalesce(now_ -> 'cost', 'null'), coalesce(now_ -> 'delivery', 'null'), lower(public.monitor_trim(now_ ->> 'supplier')));
  if was is not null and v_from in ('received', 'rejected', 'cancelled') then v_no := 'this request is finished';
  elsif was is not null and was -> 'item' is distinct from now_ -> 'item' then v_no := 'a request can not be moved to another item';
  elsif v_to = 'received' or exists (select 1 from unnest(c_came) c where public.monitor_buy_num(was -> c) <> public.monitor_buy_num(now_ -> c))
    or coalesce(was -> 'receivedOn', 'null') <> coalesce(now_ -> 'receivedOn', 'null') then v_no := 'what came is written down at Goods in';
  elsif v_to not in ('draft', 'approved', 'rejected', 'ordered', 'cancelled') then v_no := 'a request is a draft, approved, rejected, ordered or cancelled';
  elsif was is not null and v_to = 'cancelled' then
    return was || jsonb_build_object('state', 'cancelled', 'said', coalesce(nullif(case when jsonb_typeof(now_ -> 'said') = 'string' then public.monitor_trim(now_ ->> 'said') else '' end, ''), was ->> 'said', ''));
  elsif not public.monitor_buy_over(now_ -> 'qty', 0) then v_no := 'say how much, above 0';
  elsif not (public.monitor_buy_none(now_ -> 'cost') or public.monitor_buy_over(now_ -> 'cost', 0, true)) or not (public.monitor_buy_none(now_ -> 'delivery') or public.monitor_buy_over(now_ -> 'delivery', 0, true)) then v_no := 'a price is a number of 0 or more';
  elsif not public.monitor_buy_none(now_ -> 'expected') and public.monitor_quote_date(now_ ->> 'expected') is null then v_no := 'the day it is expected is not a date';
  elsif was is null then
    if v_to <> 'draft' then v_no := 'a new request waits for a yes first'; end if;
  elsif v_from = 'draft' then
    if v_to = 'ordered' then v_no := 'nobody has said yes to this request'; elsif v_to = 'approved' then v_no := public.monitor_supplier_no(p_site, now_ ->> 'supplier'); end if;
  elsif v_to in ('draft', 'rejected') or v_from = 'ordered' and v_to = 'approved' then v_no := 'an order that had a yes can not go back: close it instead';
  elsif not v_moved then
    if v_to <> v_from then v_no := public.monitor_supplier_no(p_site, now_ ->> 'supplier'); end if;
  elsif not public.monitor_buy_said(now_ -> 'changed', 200) then v_no := 'say why the order is changed, in up to 200 characters';
  elsif v_to <> v_from then v_no := 'change it first, then mark it ordered';
  elsif public.monitor_buy_come(was) > 0 and lower(public.monitor_trim(was ->> 'supplier')) <> lower(public.monitor_trim(now_ ->> 'supplier')) then v_no := 'some of it has come: close this order and ask again';
  elsif public.monitor_buy_num(now_ -> 'qty') < public.monitor_buy_come(was) then v_no := format('%s %s has come already', public.monitor_buy_come(was), was ->> 'unit');
  else v_no := public.monitor_supplier_no(p_site, now_ ->> 'supplier'); end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;

  v := now_ - c_kept - 'changed';
  if was is null then return v || jsonb_build_object('askedBy', p_who, 'askedAt', p_at, 'version', 1); end if;
  -- The quote it was chosen from stays with it while its terms do. Who may not see quotes is not shown it, so its absence changes nothing.
  if coalesce(was -> 'chose', 'null') <> 'null' then
    if v_moved and now_ -> 'offer' is not distinct from was -> 'offer' and now_ -> 'chose' is not distinct from was -> 'chose' then v := v - 'offer' - 'chose';
    elsif not v_moved and coalesce(now_ -> 'chose', 'null') = 'null' then v := v || jsonb_build_object('offer', was -> 'offer', 'chose', was -> 'chose'); end if;
  end if;
  foreach f in array c_kept loop if was ? f then v := jsonb_set(v, array[f], was -> f); end if; end loop;
  v := v || jsonb_build_object('version', greatest(1, public.monitor_buy_num(was -> 'version'))::int);
  if v_from = 'draft' then return v || case when v_to = 'approved' then jsonb_build_object('approvedBy', p_who, 'approvedAt', p_at) else '{}' end; end if;
  if v_moved then
    v := v || jsonb_build_object('version', (v ->> 'version')::int + 1, 'approvedBy', p_who, 'approvedAt', p_at, 'versions', case when jsonb_typeof(was -> 'versions') = 'array' then was -> 'versions' else '[]' end
      || jsonb_build_array(jsonb_build_object('n', (v ->> 'version')::int, 'qty', was -> 'qty', 'cost', was -> 'cost', 'delivery', was -> 'delivery', 'supplier', public.monitor_trim(was ->> 'supplier'), 'by', was -> 'approvedBy', 'at', was -> 'approvedAt', 'why', public.monitor_trim(now_ ->> 'changed')))); end if;
  if v_from = 'approved' and v_to = 'ordered' then v := v || jsonb_build_object('orderedBy', p_who, 'orderedAt', p_at); end if;
  -- The first day the supplier gave is what it is judged by, however often the day is moved.
  if v_to = 'ordered' and public.monitor_buy_none(v -> 'promised') and not public.monitor_buy_none(now_ -> 'expected') then v := v || jsonb_build_object('promised', now_ -> 'expected'); end if;
  return v || jsonb_build_object('state', public.monitor_buy_state(v));
end $$;
revoke all on function public.monitor_keep_purchase(uuid, jsonb, jsonb, text, bigint) from public, anon, authenticated;

create or replace function public.monitor_offer_no(p_site uuid, o jsonb) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_today text := public.monitor_quote_today(p_site); v_breaks jsonb := case when public.monitor_buy_none(o -> 'breaks') then '[]' else o -> 'breaks' end;
begin
  if not public.monitor_buy_said(o -> 'supplier', 60) then return 'name the supplier, in up to 60 characters'; end if;
  if not public.monitor_buy_over(o -> 'each', 0) then return 'give the price for one, above 0'; end if;
  if jsonb_typeof(v_breaks) <> 'array' then return 'a price break is an amount and a price, both above 0'; end if;
  if jsonb_array_length(v_breaks) > 10 or exists (select 1 from jsonb_array_elements(v_breaks) b where not public.monitor_buy_over(b -> 'from', 0) or not public.monitor_buy_over(b -> 'each', 0)) then return 'a price break is an amount and a price, both above 0'; end if;
  if not public.monitor_buy_none(o -> 'min') and not public.monitor_buy_over(o -> 'min', 0) then return 'the smallest order has to be above 0'; end if;
  if not public.monitor_buy_none(o -> 'delivery') and not public.monitor_buy_over(o -> 'delivery', 0, true) then return 'the delivery cost has to be 0 or more'; end if;
  if coalesce(o ->> 'cur', '') !~ '^[A-Z]{3}$' then return 'give the currency in three letters, like EUR'; end if;
  if o ->> 'cur' <> 'EUR' and not public.monitor_buy_none(o -> 'rate') then
    if not public.monitor_buy_over(o -> 'rate', 0) then return 'the exchange rate has to be above 0'; end if;
    if public.monitor_quote_date(o ->> 'rateOn') is null or o ->> 'rateOn' > v_today then return 'give the day of the exchange rate, today or earlier'; end if;
  end if;
  if not public.monitor_buy_none(o -> 'days') and not (public.monitor_buy_over(o -> 'days', 0, true) and public.monitor_buy_num(o -> 'days') <= 1000 and public.monitor_buy_num(o -> 'days') % 1 = 0) then return 'the delivery time is a number of whole days'; end if;
  if not public.monitor_buy_none(o -> 'until') and public.monitor_quote_date(o ->> 'until') is null then return 'the day the quote is valid until is not a date'; end if;
  if public.monitor_quote_date(o ->> 'got') is null or o ->> 'got' > v_today then return 'give the day the quote came, today or earlier'; end if;
  return null;
end $$;
revoke all on function public.monitor_offer_no(uuid, jsonb) from public, anon, authenticated;

-- ---- The rules, on every way in --------------------------------------------------------------------------------------
-- Its name puts it before monitor_team_records, which then asks who may, of the record as it will be kept.
create or replace function public.monitor_guard_buying() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_site uuid := case when tg_op = 'DELETE' then old.site_id else new.site_id end; v_kind text := case when tg_op = 'DELETE' then old.kind else new.kind end;
  v_who text := case when auth.uid() is null then 'Halberd' else public.monitor_member_name() end; v_at bigint := floor(extract(epoch from clock_timestamp())); v_no text;
begin
  if current_setting('halberd.goods', true) = txid_current()::text then return case when tg_op = 'DELETE' then old else new end; end if;   -- monitor_goods, which has asked already
  if v_kind = 'stock-move' then
    if new.body ->> 'why' = 'received' then raise exception 'what came is written down at Goods in' using errcode = '22023'; end if;
    return new; end if;
  perform 1 from public.monitor_sites s where s.id = v_site for no key update;
  if not found then return case when tg_op = 'DELETE' then old else new end; end if;   -- the site itself is being removed
  if tg_op = 'DELETE' then
    if v_kind = 'supplier' then v_no := 'a supplier can not be removed: stop it instead';
    elsif v_kind = 'receipt' then v_no := 'a delivery can not be removed';
    elsif v_kind = 'purchase' and old.body ->> 'state' is distinct from 'draft' then v_no := 'an order that had a yes can not be removed: close it instead'; end if;
    if v_no is not null then raise exception '%', v_no using errcode = '42501'; end if;
    return old;
  end if;
  if v_kind = 'receipt' then raise exception 'what came is written down at Goods in' using errcode = '22023';
  elsif v_kind = 'offer' then v_no := public.monitor_offer_no(v_site, new.body); if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  elsif v_kind = 'supplier' then new.body := public.monitor_keep_supplier(v_site, new.id, case when tg_op = 'UPDATE' then old.body end, new.body, v_who, v_at);
  else new.body := public.monitor_keep_purchase(v_site, case when tg_op = 'UPDATE' then old.body end, new.body, v_who, v_at); end if;
  return new;
end $$;
revoke all on function public.monitor_guard_buying() from public, anon, authenticated;
drop trigger if exists monitor_guard_buying on public.monitor_records;
create trigger monitor_guard_buying before insert or update of body on public.monitor_records
  for each row when (new.kind in ('supplier', 'offer', 'purchase', 'receipt', 'stock-move')) execute function public.monitor_guard_buying();
drop trigger if exists monitor_guard_buying_gone on public.monitor_records;
create trigger monitor_guard_buying_gone before delete on public.monitor_records
  for each row when (old.kind in ('supplier', 'purchase', 'receipt')) execute function public.monitor_guard_buying();

-- ---- Goods in --------------------------------------------------------------------------------------------------------
-- One record of a step, kept and logged as monitor_save_record does.
create or replace function public.monitor_goods_keep(p_site uuid, p_kind text, p_id text, p_body jsonb, p_who text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.monitor_records;
begin
  update public.monitor_records r set body = p_body, rev = r.rev + 1, who = p_who, user_id = auth.uid(), at = now() where r.site_id = p_site and r.kind = p_kind and r.id = p_id returning * into v;
  if not found then
    if (select count(*) from public.monitor_records r where r.site_id = p_site and r.kind = p_kind) >= public.monitor_record_most(p_kind) then raise exception 'this list is full' using errcode = '54000'; end if;
    insert into public.monitor_records (site_id, kind, id, body, who, user_id) values (p_site, p_kind, p_id, p_body, p_who, auth.uid()) returning * into v; end if;
  insert into public.monitor_record_log (site_id, kind, id, rev, body, who, user_id) values (p_site, p_kind, p_id, v.rev, v.body, p_who, auth.uid());
  return jsonb_build_object('kind', v.kind, 'id', v.id, 'body', v.body, 'rev', v.rev, 'by', v.who, 'at', extract(epoch from v.at)::bigint);
end $$;
revoke all on function public.monitor_goods_keep(uuid, text, text, jsonb, text) from public, anon, authenticated;

-- One step: {"do":"arrive","id","purchase","qty","on","batch","doc"}, {"do":"check","id","good","saw","why","paid","seq"} or
-- {"do":"settle","id","what","why","again","expected","seq"}. Gives back every record it kept, [] when this very step was done already.
create or replace function public.monitor_goods(p_site uuid, p_act jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; p jsonb; i jsonb; v_id text := p_act ->> 'id'; v_do text := p_act ->> 'do'; v_pid text; v_qty numeric; v_bad numeric; v_why text; v_saw text; v_batch text; v_doc text; v_no text; v_more jsonb;
  v_who text; v_at bigint := floor(extract(epoch from clock_timestamp())); v_seq jsonb; v_out jsonb := '[]'; v_move jsonb; v_again boolean; v_what text; v_lost boolean := false;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  perform public.monitor_team_allow(p_site, array['owner', 'manager', 'technician']);
  if (select count(*) from public.monitor_record_log l where l.site_id = p_site and l.at > now() - interval '1 minute') >= 600 then raise exception 'too many changes at once: try again shortly' using errcode = '54000'; end if;
  if coalesce(v_do, '') not in ('arrive', 'check', 'settle') then raise exception 'no such step' using errcode = '22023'; end if;
  if coalesce(v_id, '') !~ '^[A-Za-z0-9._:-]{1,78}$' then raise exception 'this id can not be used' using errcode = '22023'; end if;
  v_who := public.monitor_member_name();
  v_why := case when jsonb_typeof(p_act -> 'why') = 'string' then public.monitor_trim(p_act ->> 'why') else '' end;
  v_seq := case when jsonb_typeof(p_act -> 'seq') = 'number' then p_act -> 'seq' else to_jsonb(floor(extract(epoch from clock_timestamp()) * 1000)) end;
  -- The records first, then the site: the order every other save takes them in.
  select x.body into r from public.monitor_records x where x.site_id = p_site and x.kind = 'receipt' and x.id = v_id for update;
  v_pid := case when r is null then p_act ->> 'purchase' else r ->> 'purchase' end;
  select x.body into p from public.monitor_records x where x.site_id = p_site and x.kind = 'purchase' and x.id = v_pid for update;
  -- Of two at once with the same id, the second waited for the order, and now sees the first.
  if r is null then select x.body into r from public.monitor_records x where x.site_id = p_site and x.kind = 'receipt' and x.id = v_id for update; end if;
  if v_do = 'check' and r is not null then select x.body into i from public.monitor_records x where x.site_id = p_site and x.kind = 'item' and x.id = r ->> 'item' for update; end if;
  perform 1 from public.monitor_sites s where s.id = p_site for no key update;

  if v_do = 'arrive' then
    v_qty := case when jsonb_typeof(p_act -> 'qty') = 'number' then trim_scale(round((p_act ->> 'qty')::numeric, 2)) end;
    v_batch := left(case when jsonb_typeof(p_act -> 'batch') = 'string' then public.monitor_trim(p_act ->> 'batch') else '' end, 80); v_doc := left(case when jsonb_typeof(p_act -> 'doc') = 'string' then public.monitor_trim(p_act ->> 'doc') else '' end, 80);
    if r is not null then
      if (r ->> 'purchase', (r ->> 'came')::numeric, r ->> 'on', r ->> 'batch', r ->> 'doc') is not distinct from (p_act ->> 'purchase', v_qty, p_act ->> 'on', v_batch, v_doc) then return v_out; end if;
      v_no := 'this delivery was already written down as something else';
    elsif p is null then v_no := 'no such order';
    elsif p ->> 'state' is distinct from 'ordered' then v_no := 'this order is not placed, or is finished';
    elsif coalesce(v_qty, 0) <= 0 then v_no := 'say how much came, above 0';
    elsif public.monitor_quote_date(p_act ->> 'on') is null or p_act ->> 'on' > public.monitor_quote_today(p_site) then v_no := 'give the day it came, today or earlier'; end if;
    if v_no is null then
      r := jsonb_build_object('purchase', v_pid, 'item', p -> 'item', 'name', p -> 'name', 'unit', p -> 'unit', 'supplier', public.monitor_trim(p ->> 'supplier'), 'came', v_qty, 'on', p_act ->> 'on', 'batch', v_batch, 'doc', v_doc, 'state', 'waiting', 'wroteBy', v_who, 'wroteAt', v_at);
      v_more := jsonb_build_object('waiting', public.monitor_buy_num(p -> 'waiting') + v_qty);
    end if;
  elsif r is null or p is null then v_no := 'no such delivery';
  elsif v_do = 'check' then
    v_qty := case when jsonb_typeof(p_act -> 'good') = 'number' then trim_scale(round((p_act ->> 'good')::numeric, 2)) end;
    v_saw := case when jsonb_typeof(p_act -> 'saw') = 'string' then public.monitor_trim(p_act ->> 'saw') else '' end; v_bad := trim_scale((r ->> 'came')::numeric - v_qty);
    if r ->> 'state' <> 'waiting' then
      if (r ->> 'good')::numeric = v_qty then return v_out; end if;
      v_no := 'this delivery was checked already by ' || (r ->> 'checkedBy');
    elsif v_qty is null or v_qty < 0 or v_bad < 0 then v_no := 'say how much is good, from 0 to ' || (r ->> 'came');
    elsif length(v_saw) not between 1 and 300 then v_no := 'say what was checked, in up to 300 characters';
    elsif v_bad > 0 and length(v_why) not between 1 and 200 then v_no := 'say what is wrong with the rest, in up to 200 characters';
    elsif coalesce(p_act -> 'paid', 'null') <> 'null' and not public.monitor_buy_over(p_act -> 'paid', 0, true) then v_no := 'the price paid has to be 0 or more'; end if;
    if v_no is null then
      v_more := jsonb_build_object('waiting', public.monitor_buy_num(p -> 'waiting') - (r ->> 'came')::numeric, 'received', public.monitor_buy_num(p -> 'received') + v_qty, 'aside', public.monitor_buy_num(p -> 'aside') + v_bad)
        || case when v_qty > 0 then jsonb_build_object('receivedOn', greatest(p ->> 'receivedOn', r ->> 'on')) else '{}' end;
      r := r || jsonb_build_object('state', case when v_bad > 0 then 'aside' else 'done' end, 'good', v_qty, 'bad', v_bad, 'saw', v_saw, 'why', case when v_bad > 0 then v_why else '' end, 'paid', p_act -> 'paid', 'checkedBy', v_who, 'checkedAt', v_at);
      if v_qty > 0 then v_move := jsonb_build_object('n', 1, 'qty', v_qty); end if;
      i := case when coalesce(p_act -> 'paid', 'null') <> 'null' and i is not null then i || jsonb_build_object('cost', p_act -> 'paid', 'costBasis', 'paid') end;
    end if;
  else
    v_what := p_act ->> 'what'; v_again := v_what is distinct from 'accept' and p_act -> 'again' is not distinct from 'true'; i := null;
    if r ->> 'state' = 'done' and r ->> 'what' = v_what then return v_out; end if;
    if r ->> 'state' <> 'aside' then v_no := 'nothing of this delivery waits for a decision';
    elsif coalesce(v_what, '') not in ('back', 'scrap', 'accept') then v_no := 'say what happens to it: sent back, scrapped or accepted after all';
    elsif v_what = 'accept' and coalesce(public.monitor_role(p_site), '') not in ('owner', 'manager') then raise exception 'only an owner or a manager accepts goods that failed the check' using errcode = '42501';
    elsif length(v_why) not between 1 and 200 then v_no := 'say why, in up to 200 characters';
    elsif v_again and not public.monitor_buy_none(p_act -> 'expected') and public.monitor_quote_date(p_act ->> 'expected') is null then v_no := 'the day the replacement is expected is not a date'; end if;
    if v_no is null then
      v_bad := (r ->> 'bad')::numeric;
      v_more := jsonb_build_object('aside', public.monitor_buy_num(p -> 'aside') - v_bad)
        || case when v_what = 'accept' then jsonb_build_object('received', public.monitor_buy_num(p -> 'received') + v_bad, 'receivedOn', greatest(p ->> 'receivedOn', r ->> 'on'))
          when not v_again then jsonb_build_object('less', public.monitor_buy_num(p -> 'less') + v_bad) else '{}' end
        || case when v_again and not public.monitor_buy_none(p_act -> 'expected') then jsonb_build_object('expected', p_act -> 'expected') else '{}' end;
      r := r || jsonb_build_object('state', 'done', 'what', v_what, 'again', v_again, 'whatWhy', v_why, 'whatBy', v_who, 'whatAt', v_at);
      if v_what = 'accept' then v_move := jsonb_build_object('n', 2, 'qty', v_bad); end if;
    end if;
  end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;

  p := p || v_more || jsonb_build_object('promised', coalesce(nullif(p ->> 'promised', ''), nullif(p ->> 'expected', '')));
  p := p || jsonb_build_object('state', public.monitor_buy_state(p));
  perform set_config('halberd.goods', txid_current()::text, true);
  v_out := v_out || public.monitor_goods_keep(p_site, 'receipt', v_id, r, v_who) || public.monitor_goods_keep(p_site, 'purchase', v_pid, p, v_who);
  if v_move is not null then
    v_out := v_out || public.monitor_goods_keep(p_site, 'stock-move', format('%s-%s', v_id, v_move ->> 'n'), jsonb_build_object('item', r -> 'item', 'qty', v_move -> 'qty', 'why', 'received', 'order', null, 'receipt', v_id, 'purchase', v_pid, 'seq', v_seq)
      || case when r ->> 'batch' <> '' then jsonb_build_object('batch', r ->> 'batch') else '{}' end, v_who); end if;
  if v_do = 'check' and i is not null then v_out := v_out || public.monitor_goods_keep(p_site, 'item', r ->> 'item', i, v_who); end if;
  perform set_config('halberd.goods', '', true);
  -- Who may not see quotes is not shown them here either.
  if not public.monitor_sees_costs(p_site) then select jsonb_agg(case when x ->> 'kind' = 'purchase' then jsonb_set(x, '{body}', (x -> 'body') - 'offer' - 'chose') else x end) into v_out from jsonb_array_elements(v_out) x; end if;
  return v_out;
end $$;
revoke all on function public.monitor_goods(uuid, jsonb) from public, anon;
grant execute on function public.monitor_goods(uuid, jsonb) to authenticated;
