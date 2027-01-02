-- Budgets and invoice references: the rules of monitor/budget.mjs and monitor/invoice.mjs, kept by the database. Both must give the same answers in the same
-- words (supabase/tests/money-same.mjs). Run after team.sql and buying.sql. Safe to re-run. The way back is undo-money.sql.
-- Both are records (records.sql), of the kinds 'budget' and 'invoice'. Only an owner or a manager sees or changes them (records.sql, team.sql), and a
-- manager says yes to a budget up to their limit. Nothing here sends an invoice, takes a payment or changes an account.
do $$ begin
  if to_regprocedure('public.monitor_sees_costs(uuid)') is null or to_regprocedure('public.monitor_goods(uuid, jsonb)') is null then raise exception 'run supabase/team.sql and supabase/buying.sql first, then this file'; end if;
end $$;

-- What was typed, with no space around it; '' for nothing or no text at all.
create or replace function public.monitor_words(p jsonb) returns text
language sql immutable set search_path = '' as $$ select case when jsonb_typeof(p) = 'string' then public.monitor_trim(p #>> '{}') else '' end $$;
revoke all on function public.monitor_words(jsonb) from public, anon, authenticated;
create or replace function public.monitor_blank(p jsonb) returns boolean
language sql immutable set search_path = '' as $$ select p is null or p = 'null' or p = '""' $$;
revoke all on function public.monitor_blank(jsonb) from public, anon, authenticated;
create or replace function public.monitor_cents(p jsonb, p_low numeric) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(case when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric % 1 = 0 and (p #>> '{}')::numeric between p_low and 1e11 end, false) $$;
revoke all on function public.monitor_cents(jsonb, numeric) from public, anon, authenticated;

-- ---- Budgets -----------------------------------------------------------------------------------------------------------
create or replace function public.monitor_budget_lines(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'array' then coalesce((select jsonb_agg(jsonb_build_object('kind', l -> 'kind', 'cents', l -> 'cents') order by k) from jsonb_array_elements(p) with ordinality x (l, k)), '[]') else '[]' end
$$;
revoke all on function public.monitor_budget_lines(jsonb) from public, anon, authenticated;
create or replace function public.monitor_budget_total(p jsonb) returns numeric
language sql immutable set search_path = '' as $$ select coalesce(sum(case when public.monitor_cents(l -> 'cents', 0) then (l ->> 'cents')::numeric end), 0) from jsonb_array_elements(public.monitor_budget_lines(p)) l $$;
revoke all on function public.monitor_budget_total(jsonb) from public, anon, authenticated;
create or replace function public.monitor_budget_no(p_about text, p jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare v_kinds text[] := case p_about when 'job' then array['material', 'machine', 'labour', 'tooling', 'outside', 'energy', 'delivery', 'overhead', 'other'] else array['wages', 'rent', 'materials', 'outside', 'other'] end;
begin
  if jsonb_typeof(p) is distinct from 'array' then return 'put an amount beside at least one kind of cost'; end if;
  if jsonb_array_length(p) not between 1 and 20 then return 'put an amount beside at least one kind of cost'; end if;
  if exists (select 1 from jsonb_array_elements(p) l where jsonb_typeof(l -> 'kind') is distinct from 'string' or not (l ->> 'kind') = any(v_kinds)) then return 'a budget line is of a kind that is not kept'; end if;
  if (select count(distinct l ->> 'kind') from jsonb_array_elements(p) l) < jsonb_array_length(p) then return 'each kind of cost is budgeted once'; end if;
  if exists (select 1 from jsonb_array_elements(p) l where not public.monitor_cents(l -> 'cents', 0)) then return 'an amount is whole cents, 0 or more'; end if;
  return case when public.monitor_budget_total(p) > 0 then null else 'the budget has to be above 0' end;
end $$;
revoke all on function public.monitor_budget_no(text, jsonb) from public, anon, authenticated;

create or replace function public.monitor_keep_budget(p_id text, p_was jsonb, p_now jsonb, p_who text, p_at bigint) returns jsonb
language plpgsql immutable security definer set search_path = '' as $$
declare v_no text; v_about text := p_now ->> 'about'; v_state text := p_now ->> 'state'; v_lines jsonb := public.monitor_budget_lines(p_now -> 'lines'); v_old jsonb := public.monitor_budget_lines(p_was -> 'lines');
  v_yes boolean := p_now ->> 'state' is not distinct from 'approved'; v_next jsonb := case when jsonb_typeof(p_now -> 'next') = 'object' then p_now -> 'next' end; v_wait jsonb := case when jsonb_typeof(p_was -> 'next') = 'object' then p_was -> 'next' end; v_up boolean;
begin
  if p_was is null then
    if not coalesce(case v_about when 'job' then public.monitor_said(p_now -> 'ref', 70) and length(p_now ->> 'ref') <= 70 when 'month' then jsonb_typeof(p_now -> 'ref') = 'string' and p_now ->> 'ref' ~ '^\d{4}-(0[1-9]|1[0-2])$' end, false) then v_no := 'choose the job or the month it is for';
    elsif p_id <> format('%s.%s', v_about, p_now ->> 'ref') then v_no := 'this id does not belong to that budget';
    elsif v_state is distinct from 'draft' or p_now -> 'n' is distinct from '1' then v_no := 'a new budget is a draft until someone approves it';
    else v_no := public.monitor_budget_no(v_about, p_now -> 'lines'); end if;
  elsif (p_was -> 'about', p_was -> 'ref') is distinct from (p_now -> 'about', p_now -> 'ref') then v_no := 'a budget stays with its job or its month';
  elsif p_was ->> 'state' = 'draft' then
    if v_state is null or v_state not in ('draft', 'approved') or p_now -> 'n' is distinct from p_was -> 'n' then v_no := 'approve it or keep it as a draft';
    elsif v_yes and v_lines <> v_old then v_no := 'save it first, then approve it';
    else v_no := public.monitor_budget_no(v_about, p_now -> 'lines'); end if;
  else
    v_up := v_yes and p_now -> 'n' is not distinct from to_jsonb((p_was ->> 'n')::numeric + 1);
    if v_up then v_no := case when v_wait is not null and public.monitor_budget_lines(v_wait -> 'lines') = v_lines then null else 'nothing waits to be approved like that: look at it again' end;
    elsif not v_yes or p_now -> 'n' is distinct from p_was -> 'n' or v_lines <> v_old then v_no := 'an approved budget does not change: propose a new version';
    elsif v_next is not null then
      v_no := coalesce(public.monitor_budget_no(v_about, v_next -> 'lines'), case when public.monitor_budget_lines(v_next -> 'lines') = v_old then 'the new version is the same as the one that holds' when not public.monitor_said(v_next -> 'why', 300) then 'say why it changes, in up to 300 characters' end);
    end if;
  end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  if p_was is null or p_was ->> 'state' = 'draft' then
    return jsonb_build_object('about', v_about, 'ref', p_now -> 'ref', 'n', 1, 'state', v_state, 'lines', v_lines, 'why', null, 'madeBy', case when v_yes then p_was ->> 'madeBy' else p_who end, 'madeAt', case when v_yes then p_was -> 'madeAt' else to_jsonb(p_at) end,
      'approvedBy', case when v_yes then p_who end, 'approvedAt', case when v_yes then p_at end, 'next', null, 'versions', '[]'::jsonb);
  end if;
  if not v_up then
    return p_was || jsonb_build_object('next', case when v_next is null then null when v_wait is not null and public.monitor_budget_lines(v_next -> 'lines') = v_wait -> 'lines' and public.monitor_words(v_next -> 'why') = v_wait ->> 'why' then v_wait
      else jsonb_build_object('lines', public.monitor_budget_lines(v_next -> 'lines'), 'why', public.monitor_words(v_next -> 'why'), 'by', p_who, 'at', p_at) end);
  end if;
  return p_was || jsonb_build_object('n', p_now -> 'n', 'lines', v_wait -> 'lines', 'why', v_wait -> 'why', 'madeBy', v_wait -> 'by', 'madeAt', v_wait -> 'at', 'approvedBy', p_who, 'approvedAt', p_at, 'next', null,
    'versions', (p_was -> 'versions') || jsonb_build_array(jsonb_build_object('n', p_was -> 'n', 'lines', p_was -> 'lines', 'why', p_was -> 'why', 'by', p_was -> 'approvedBy', 'at', p_was -> 'approvedAt')));
end $$;
revoke all on function public.monitor_keep_budget(text, jsonb, jsonb, text, bigint) from public, anon, authenticated;

-- ---- Invoice references --------------------------------------------------------------------------------------------------
-- What the invoice itself says, as it is kept.
create or replace function public.monitor_invoice_says(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('way', p -> 'way', 'number', public.monitor_words(p -> 'number'), 'party', public.monitor_words(p -> 'party'), 'job', case when not public.monitor_blank(p -> 'job') then p -> 'job' end, 'purchase', case when not public.monitor_blank(p -> 'purchase') then p -> 'purchase' end,
    'kind', case when not public.monitor_blank(p -> 'kind') then p -> 'kind' end, 'date', p -> 'date', 'due', case when not public.monitor_blank(p -> 'due') then p -> 'due' end, 'net', p -> 'net', 'vat', p -> 'vat', 'cur', p -> 'cur',
    'rate', case when p ->> 'cur' <> 'EUR' then p -> 'rate' end, 'rateOn', case when p ->> 'cur' <> 'EUR' then p -> 'rateOn' end)
$$;
revoke all on function public.monitor_invoice_says(jsonb) from public, anon, authenticated;
create or replace function public.monitor_keep_invoice(p_site uuid, p_id text, p_was jsonb, p_now jsonb, p_who text, p_at bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_no text; v_says jsonb; v_why text; v_same boolean; v_today text;
begin
  v_today := public.monitor_quote_today(p_site);
  v_says := public.monitor_invoice_says(p_now); v_same := p_was is not null and public.monitor_invoice_says(p_was) = v_says;
  if p_was is not null and not public.monitor_blank(p_was -> 'paid') and (p_now is null or not v_same) then v_no := 'this invoice is marked paid: take that back first';
  elsif p_now is null then return null;
  elsif p_now -> 'way' is distinct from '"in"' and p_now -> 'way' is distinct from '"out"' then v_no := 'an invoice is to a customer or from a supplier';
  elsif not public.monitor_said(p_now -> 'number', 40) then v_no := 'give the invoice number, in up to 40 characters';
  elsif not public.monitor_said(p_now -> 'party', 60) then v_no := 'say who it is to or from, in up to 60 characters';
  elsif exists (select 1 from public.monitor_records r where r.site_id = p_site and r.kind = 'invoice' and r.id <> p_id and r.body -> 'way' = p_now -> 'way' and lower(r.body ->> 'number') = lower(v_says ->> 'number') and lower(r.body ->> 'party') = lower(v_says ->> 'party')) then v_no := format('invoice %s is on the list already', v_says ->> 'number');
  elsif p_now ->> 'way' = 'out' and (not public.monitor_blank(p_now -> 'purchase') or not public.monitor_blank(p_now -> 'kind')) then v_no := 'only a supplier’s invoice is for an order or a kind of cost';
  elsif not public.monitor_blank(p_now -> 'purchase') and not exists (select 1 from public.monitor_records r where r.site_id = p_site and r.kind = 'purchase' and to_jsonb(r.id) = p_now -> 'purchase') then v_no := 'that order is not on the list';
  elsif not public.monitor_blank(p_now -> 'purchase') and not public.monitor_blank(p_now -> 'kind') then v_no := 'the order says what it is for already';
  elsif p_now ->> 'way' = 'in' and public.monitor_blank(p_now -> 'purchase') and (not public.monitor_blank(p_now -> 'job') or not public.monitor_blank(p_now -> 'kind')) and (public.monitor_blank(p_now -> 'job') or p_now -> 'kind' not in ('"outside"', '"tooling"', '"delivery"', '"other"')) then v_no := 'choose the job and what kind of cost it is';
  elsif public.monitor_quote_date(p_now ->> 'date') is null or public.monitor_quote_date(p_now ->> 'date') > v_today then v_no := 'give the day of the invoice, today or earlier';
  elsif not public.monitor_blank(p_now -> 'due') and coalesce(public.monitor_quote_date(p_now ->> 'due') < public.monitor_quote_date(p_now ->> 'date'), true) then v_no := 'the day it is due is a date on or after the invoice';
  elsif not public.monitor_cents(p_now -> 'net', 1) then v_no := 'the amount without VAT is whole cents, above 0';
  elsif not public.monitor_blank(p_now -> 'vat') and not public.monitor_cents(p_now -> 'vat', 0) then v_no := 'the VAT is whole cents, 0 or more';
  elsif jsonb_typeof(p_now -> 'cur') is distinct from 'string' or p_now ->> 'cur' !~ '^[A-Z]{3}$' then v_no := 'give the currency in three letters, like EUR';
  elsif p_now ->> 'cur' <> 'EUR' and not coalesce(case when jsonb_typeof(p_now -> 'rate') = 'number' then (p_now ->> 'rate')::numeric > 0 end, false) then v_no := 'give the exchange rate, above 0';
  elsif p_now ->> 'cur' <> 'EUR' and coalesce(public.monitor_quote_date(p_now ->> 'rateOn') > v_today, true) then v_no := 'give the day of the exchange rate, today or earlier';
  elsif not public.monitor_blank(p_now -> 'paid') and coalesce(public.monitor_quote_date(p_now ->> 'paid') > v_today, true) then v_no := 'the day it was paid is today or earlier';
  elsif length(public.monitor_words(p_now -> 'why')) > 200 then v_no := 'say why the difference is right, in up to 200 characters'; end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  -- A difference that was accepted was that difference: once what the invoice says changes, it is asked again.
  v_why := case when p_was is null or v_same then nullif(public.monitor_words(p_now -> 'why'), '') end;
  return v_says || jsonb_build_object('paid', case when not public.monitor_blank(p_now -> 'paid') then p_now -> 'paid' end, 'why', v_why,
    'whyBy', case when v_why is null then null when v_why = p_was ->> 'why' then p_was ->> 'whyBy' else p_who end, 'whyAt', case when v_why is null then null when v_why = p_was ->> 'why' then p_was -> 'whyAt' else to_jsonb(p_at) end);
end $$;
revoke all on function public.monitor_keep_invoice(uuid, text, jsonb, jsonb, text, bigint) from public, anon, authenticated;

-- ---- Every way in ----------------------------------------------------------------------------------------------------------
-- Who it is comes first, so nobody learns from a refusal what they may not see. The site's row is held, so the same invoice can't be kept twice at once.
create or replace function public.monitor_guard_money() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_site uuid := case when tg_op = 'DELETE' then old.site_id else new.site_id end; v_was jsonb := case when tg_op = 'INSERT' then null else old.body end; v_now jsonb := case when tg_op = 'DELETE' then null else new.body end;
  v_who text; v_at bigint := floor(extract(epoch from clock_timestamp()));
begin
  perform public.monitor_team_allow(v_site, array['owner', 'manager']);
  perform 1 from public.monitor_sites s where s.id = v_site for no key update;
  if not found then return case when tg_op = 'DELETE' then old else new end; end if;   -- the site itself is being removed
  v_who := case when auth.uid() is null then 'Halberd' else public.monitor_member_name() end;
  if tg_op = 'DELETE' then
    if old.kind = 'budget' and old.body ->> 'state' <> 'draft' then raise exception 'an approved budget stays on record: propose a new version instead' using errcode = '42501'; end if;
    if old.kind = 'invoice' then perform public.monitor_keep_invoice(v_site, old.id, v_was, null, v_who, v_at); end if;
    return old;
  end if;
  new.body := case when new.kind = 'budget' then public.monitor_keep_budget(new.id, v_was, v_now, v_who, v_at) else public.monitor_keep_invoice(v_site, new.id, v_was, v_now, v_who, v_at) end;
  return new;
end $$;
revoke all on function public.monitor_guard_money() from public, anon, authenticated;
drop trigger if exists monitor_guard_money on public.monitor_records;
create trigger monitor_guard_money before insert or update of body on public.monitor_records
  for each row when (new.kind in ('budget', 'invoice')) execute function public.monitor_guard_money();
drop trigger if exists monitor_guard_money_gone on public.monitor_records;
create trigger monitor_guard_money_gone before delete on public.monitor_records
  for each row when (old.kind in ('budget', 'invoice')) execute function public.monitor_guard_money();
