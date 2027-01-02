-- Who can do what, who a step is given to, and the hours people put in: the rules of monitor/eligible.mjs and monitor/worktime.mjs, kept by the database. Both must
-- give the same answers in the same words (supabase/tests/people-same.mjs). Run after team.sql, buying.sql and money.sql. Safe to re-run. The way back is undo-people.sql.
-- All are records (records.sql): 'person', 'need' (what a machine asks for), 'proof', 'permit' (a permission), 'turn' (a step given to someone) and 'time' (hours).
-- An owner or a manager changes them. A technician adds and corrects their own proof and hours until someone has answered, and takes a step themself.
-- Nothing here scores or compares anyone, and nothing judges whether a person is competent or a machine is safe.
do $$ begin
  if to_regprocedure('public.monitor_sees_costs(uuid)') is null or to_regprocedure('public.monitor_blank(jsonb)') is null then raise exception 'run supabase/team.sql and supabase/money.sql first, then this file'; end if;
end $$;
create index if not exists monitor_records_person on public.monitor_records (site_id, (body ->> 'person')) where kind in ('proof', 'permit', 'turn', 'time');

create or replace function public.monitor_long_date(p text) returns text
language sql stable set search_path = '' as $$ select to_char(p::date, 'FMDD FMMonth YYYY') $$;
revoke all on function public.monitor_long_date(text) from public, anon, authenticated;
-- A moment to its day at the site.
create or replace function public.monitor_site_day(p_site uuid, p_at timestamptz) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_tz text := (select coalesce(s.settings ->> 'timezone', 'Europe/Dublin') from public.monitor_sites s where s.id = p_site);
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = v_tz) then v_tz := 'Europe/Dublin'; end if;
  return to_char(p_at at time zone v_tz, 'YYYY-MM-DD');
end $$;
revoke all on function public.monitor_site_day(uuid, timestamptz) from public, anon, authenticated;
-- The person the signed-in account is, or null. records.sql asks, and so shows nobody anyone's proof or hours when this file is not there.
create or replace function public.monitor_own_person(p_site uuid) returns text
language sql stable security definer set search_path = '' as $$ select r.id from public.monitor_records r where r.site_id = p_site and r.kind = 'person' and r.body ->> 'account' = auth.uid()::text limit 1 $$;
revoke all on function public.monitor_own_person(uuid) from public, anon, authenticated;
create or replace function public.monitor_sees_person(p_site uuid, p_person text) returns boolean
language sql stable security definer set search_path = '' as $$ select coalesce(auth.uid() is null or public.monitor_sees_costs(p_site) or public.monitor_own_person(p_site) = p_person, false) $$;
revoke all on function public.monitor_sees_person(uuid, text) from public, anon, authenticated;
create or replace function public.monitor_person(p_site uuid, p_person text) returns jsonb
language sql stable security definer set search_path = '' as $$ select r.body from public.monitor_records r where r.site_id = p_site and r.kind = 'person' and r.id = p_person $$;
revoke all on function public.monitor_person(uuid, text) from public, anon, authenticated;
-- What was typed or chosen, or null.
create or replace function public.monitor_or(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$ select case when public.monitor_blank(p) then null else to_jsonb(public.monitor_words(p)) end $$;
revoke all on function public.monitor_or(jsonb) from public, anon, authenticated;

-- ---- Can they do it? ---------------------------------------------------------------------------------------------------------
-- [why not, what is not known] about one proof; both empty when a confirmed one covers the day. p_cert null: proof of the work at the station.
create or replace function public.monitor_proof_of(p_site uuid, p_person text, p_station text, p_work text, p_cert text, p_what text, p_on text) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare v_yes boolean; v_wait boolean; v_ended text; v_back boolean;
begin
  select bool_or(r.body ->> 'state' = 'confirmed' and r.body ->> 'from' <= p_on and (public.monitor_blank(r.body -> 'until') or r.body ->> 'until' >= p_on)), bool_or(r.body ->> 'state' = 'waiting'),
      max(r.body ->> 'until') filter (where r.body ->> 'state' = 'confirmed' and not public.monitor_blank(r.body -> 'until') and r.body ->> 'until' < p_on), bool_or(r.body ->> 'state' = 'withdrawn') into v_yes, v_wait, v_ended, v_back
    from public.monitor_records r where r.site_id = p_site and r.kind = 'proof' and r.body ->> 'person' = p_person
      and case when p_cert is null then r.body ->> 'what' = p_work and r.body ->> 'station' = p_station else r.body ->> 'what' = 'certificate' and lower(public.monitor_trim(r.body ->> 'cert')) = lower(public.monitor_trim(p_cert)) end;
  return case when v_yes then array['', ''] when v_wait then array['', format('the %s waits to be confirmed', p_what)] when v_ended is not null then array[format('the %s ended on %s', p_what, public.monitor_long_date(v_ended)), '']
    when v_back then array[format('the %s was withdrawn', p_what), ''] else array['', format('no %s is kept', p_what)] end;
end $$;
revoke all on function public.monitor_proof_of(uuid, text, text, text, text, text, text) from public, anon, authenticated;
-- { can: 'yes', 'no', 'with' or 'unknown', why: [words], here, asked, fit }: see answer() in monitor/eligible.mjs.
create or replace function public.monitor_can(p_site uuid, p_person text, p_station text, p_work text, p_on text, p_shift text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p jsonb := public.monitor_person(p_site, p_person); n jsonb; v_gone text[] := '{}'; v_bad text[] := '{}'; v_open text[] := '{}'; v_doing text := case p_work when 'set up' then 'set it up' else p_work || ' it' end; v text[]; c text; v_fit text;
  v_shifts jsonb; v_any boolean; v_now boolean; v_other boolean := false; v_next text; v_ended text; v_why text[];
begin
  select r.body into n from public.monitor_records r where r.site_id = p_site and r.kind = 'need' and r.body ->> 'station' = p_station and r.body ->> 'work' = p_work;
  if p is null then return jsonb_build_object('can', 'no', 'why', jsonb_build_array('they are not on the list'), 'here', false, 'asked', n is not null, 'fit', 'no'); end if;
  v_shifts := case when jsonb_typeof(p -> 'shifts') = 'array' then p -> 'shifts' else '[]' end;
  if not public.monitor_blank(p -> 'last') and p ->> 'last' < p_on then v_gone := v_gone || format('their last day was %s', public.monitor_long_date(p ->> 'last')); end if;
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p -> 'away') = 'array' then p -> 'away' else '[]' end) a where a ->> 'from' <= p_on and p_on <= a ->> 'to') then v_gone := v_gone || format('they are away on %s', public.monitor_long_date(p_on)); end if;
  if p_shift <> '' and jsonb_array_length(v_shifts) > 0 and not exists (select 1 from jsonb_array_elements_text(v_shifts) s where lower(public.monitor_trim(s)) = lower(public.monitor_trim(p_shift))) then v_gone := v_gone || format('they do not work the %s shift', p_shift); end if;
  if n is not null then
    if p_shift <> '' and jsonb_array_length(v_shifts) = 0 then v_open := v_open || 'which shifts they work is not written down'::text; end if;
    if n -> 'proof' = 'true' then v := public.monitor_proof_of(p_site, p_person, p_station, p_work, null, format('proof that they can %s', v_doing), p_on); v_bad := v_bad || array_remove(v[1:1], ''); v_open := v_open || array_remove(v[2:2], ''); end if;
    for c in select x from jsonb_array_elements_text(case when jsonb_typeof(n -> 'certs') = 'array' then n -> 'certs' else '[]' end) with ordinality t (x, k) order by k loop
      v := public.monitor_proof_of(p_site, p_person, p_station, p_work, c, format('proof of “%s”', c), p_on); v_bad := v_bad || array_remove(v[1:1], ''); v_open := v_open || array_remove(v[2:2], '');
    end loop;
    if n -> 'permit' = 'true' then
      select count(*) > 0, bool_or(x.given and x.a <= p_on and (x.b is null or x.b >= p_on)), coalesce(bool_and(x.other) filter (where x.given and x.a <= p_on and (x.b is null or x.b >= p_on)), false), max(x.b) filter (where x.given and x.b < p_on), min(x.a) filter (where x.given and x.a > p_on)
        into v_any, v_now, v_other, v_ended, v_next
        from (select r.body ->> 'state' = 'given' as given, r.body ->> 'from' as a, nullif(r.body ->> 'until', '') as b, r.body -> 'other' = 'true' as other from public.monitor_records r
          where r.site_id = p_site and r.kind = 'permit' and r.body ->> 'person' = p_person and r.body ->> 'work' = p_work and r.body ->> 'station' = p_station) x;
      if v_now is not true then v_bad := v_bad || case when v_next is not null then format('their permission to %s starts on %s', v_doing, public.monitor_long_date(v_next)) when v_ended is not null then format('their permission to %s ended on %s', v_doing, public.monitor_long_date(v_ended))
        when v_any then format('their permission to %s was taken back', v_doing) else format('they have no permission to %s', v_doing) end; end if;
    end if;
  end if;
  v_fit := case when cardinality(v_bad) > 0 then 'no' when cardinality(v_open) > 0 then 'unknown' when v_other then 'with' else 'yes' end;
  v_why := v_gone || v_bad || v_open; if cardinality(v_gone) = 0 and v_fit = 'with' then v_why := v_why || 'they may only do it with someone who is allowed alone'::text; end if;
  return jsonb_build_object('can', case when cardinality(v_gone) > 0 then 'no' else v_fit end, 'why', to_jsonb(v_why), 'here', cardinality(v_gone) = 0, 'asked', n is not null, 'fit', v_fit);
end $$;
revoke all on function public.monitor_can(uuid, text, text, text, text, text) from public, anon, authenticated;
-- Why someone may not do it, in words, or null. The reasons are for an owner, a manager and the person themself.
create or replace function public.monitor_may_not(p_site uuid, p_person text, p_beside text, p_station text, p_work text, p_on text, p_shift text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare a jsonb := public.monitor_can(p_site, p_person, p_station, p_work, p_on, p_shift); v_who text := coalesce(public.monitor_person(p_site, p_person) ->> 'name', 'This person'); v_why text;
begin
  v_why := case when public.monitor_sees_person(p_site, p_person) then ': ' || (select string_agg(x, ', and ' order by k) from jsonb_array_elements_text(a -> 'why') with ordinality t (x, k)) else '. An owner or a manager can see why' end;
  return case a ->> 'can' when 'yes' then null when 'no' then format('%s can not do this%s', v_who, v_why) when 'unknown' then format('it is not known whether %s can do this%s', v_who, v_why)
    else case when coalesce(p_beside, '') in ('', p_person) then format('%s may only do this with someone who is allowed alone: say who', v_who)
      when public.monitor_can(p_site, p_beside, p_station, p_work, p_on, p_shift) ->> 'can' = 'yes' then null
      else format('%s is not allowed to do this alone, so can not be there for %s', coalesce(public.monitor_person(p_site, p_beside) ->> 'name', 'This person'), v_who) end end;
end $$;
revoke all on function public.monitor_may_not(uuid, text, text, text, text, text, text) from public, anon, authenticated;
-- Why a step can not begin, or go on, with these people, or null. monitor_report_step (stepwork.sql) asks, with the moment it was done.
create or replace function public.monitor_start_no(p_site uuid, p_person text, p_setter text, p_beside text, p_station text, p_setup boolean, p_at timestamptz) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_on text := public.monitor_site_day(p_site, p_at); v_run boolean; v_set boolean; v text;
begin
  foreach v in array array[p_person, p_setter, p_beside] loop if v <> '' and public.monitor_person(p_site, v) is null then return 'that person is not on the list'; end if; end loop;
  select coalesce(bool_or(r.body ->> 'work' = 'run'), false), coalesce(bool_or(r.body ->> 'work' = 'set up'), false) and p_setup into v_run, v_set from public.monitor_records r where r.site_id = p_site and r.kind = 'need' and r.body ->> 'station' = p_station;
  if (v_run or v_set) and coalesce(p_person, '') = '' then return 'say who is doing this step'; end if;
  return coalesce(case when v_run then public.monitor_may_not(p_site, p_person, p_beside, p_station, 'run', v_on, null) end, case when v_set then public.monitor_may_not(p_site, coalesce(nullif(p_setter, ''), p_person), p_beside, p_station, 'set up', v_on, null) end);
end $$;
revoke all on function public.monitor_start_no(uuid, text, text, text, text, boolean, timestamptz) from public, anon, authenticated;

-- For a day, and a shift when one is named: everyone on the list against everything a machine asks for. An owner and a manager get the reasons; a technician only the
-- answer, and the reasons about themself.
create or replace function public.monitor_who_can(p_site uuid, p_on text, p_shift text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.monitor_plan_gate(p_site);
  perform public.monitor_team_allow(p_site, array['owner', 'manager', 'technician']);
  if public.monitor_quote_date(p_on) is null then raise exception 'give a day as a date' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('person', p.id, 'station', n.body -> 'station', 'work', n.body -> 'work', 'can', x.a -> 'can') || case when public.monitor_sees_person(p_site, p.id) then jsonb_build_object('why', x.a -> 'why') else '{}' end order by p.id, n.id)
    from public.monitor_records p join public.monitor_records n on n.site_id = p_site and n.kind = 'need' cross join lateral (select public.monitor_can(p_site, p.id, n.body ->> 'station', n.body ->> 'work', p_on, p_shift) as a) x
    where p.site_id = p_site and p.kind = 'person'), '[]');
end $$;
revoke all on function public.monitor_who_can(uuid, text, text) from public, anon;
grant execute on function public.monitor_who_can(uuid, text, text) to authenticated;

-- ---- Saving each record ------------------------------------------------------------------------------------------------------
-- What is wrong with a first and a last day, or null.
create or replace function public.monitor_period_no(p jsonb) returns text
language sql immutable set search_path = '' as $$ select case when public.monitor_quote_date(p ->> 'from') is null then 'give the first day as a date'
  when not public.monitor_blank(p -> 'until') and coalesce(public.monitor_quote_date(p ->> 'until') < p ->> 'from', true) then 'the last day is a date on or after the first' end $$;
revoke all on function public.monitor_period_no(jsonb) from public, anon, authenticated;
-- A list of names, each once: whether it holds.
create or replace function public.monitor_names_ok(p jsonb, p_long int) returns boolean
language sql immutable set search_path = '' as $$ select case when public.monitor_blank(p) and p is distinct from '""' then true when jsonb_typeof(p) <> 'array' then false when jsonb_array_length(p) > 10 then false
  else (select coalesce(bool_and(public.monitor_said(x, p_long)), true) and count(distinct lower(public.monitor_words(x))) = count(*) from jsonb_array_elements(p) x) end $$;
revoke all on function public.monitor_names_ok(jsonb, int) from public, anon, authenticated;
create or replace function public.monitor_names(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$ select coalesce((select jsonb_agg(public.monitor_words(x) order by k) from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]' end) with ordinality t (x, k)), '[]') $$;
revoke all on function public.monitor_names(jsonb) from public, anon, authenticated;

create or replace function public.monitor_keep_person(p_site uuid, p_id text, p_was jsonb, p_now jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_no text; v_today text := public.monitor_quote_today(p_site); v_away boolean;
begin
  if p_now is null then
    if exists (select 1 from public.monitor_records r where r.site_id = p_site and r.kind in ('proof', 'permit', 'turn', 'time') and p_id in (r.body ->> 'person', r.body ->> 'beside'))
      or exists (select 1 from public.monitor_step_reports r where r.site_id = p_site and p_id in (r.person, r.setter, r.beside)) then raise exception 'there are records about them: give their last day instead' using errcode = '22023'; end if;
    return null;
  end if;
  v_away := case when public.monitor_blank(p_now -> 'away') and p_now -> 'away' is distinct from '""' then true when jsonb_typeof(p_now -> 'away') <> 'array' then false
    else not exists (select 1 from jsonb_array_elements(p_now -> 'away') a where public.monitor_quote_date(a ->> 'from') is null or public.monitor_quote_date(a ->> 'to') is null or a ->> 'to' < a ->> 'from') end;
  if not public.monitor_said(p_now -> 'name', 60) then v_no := 'give a name or a role, in up to 60 characters';
  elsif exists (select 1 from public.monitor_records r where r.site_id = p_site and r.kind = 'person' and r.id <> p_id and lower(public.monitor_trim(r.body ->> 'name')) = lower(public.monitor_words(p_now -> 'name')) and (public.monitor_blank(r.body -> 'last') or r.body ->> 'last' >= v_today)) then v_no := 'someone of that name is already on the list';
  elsif not public.monitor_blank(p_now -> 'type') and p_now -> 'type' not in ('"employee"', '"contractor"') then v_no := 'say whether they are an employee or a contractor';
  elsif public.monitor_typed(p_now -> 'company') > 80 then v_no := 'give the company in up to 80 characters';
  elsif not public.monitor_blank(p_now -> 'last') and public.monitor_quote_date(p_now ->> 'last') is null then v_no := 'give their last day as a date';
  elsif not public.monitor_names_ok(p_now -> 'shifts', 40) then v_no := 'name each shift once, in up to 40 characters';
  elsif not v_away then v_no := 'give the first and the last day away, in that order';
  elsif not public.monitor_blank(p_now -> 'account') then
    if p_now -> 'account' is distinct from p_was -> 'account' and not exists (select 1 from public.monitor_site_members m where m.site_id = p_site and m.user_id::text = p_now ->> 'account') then v_no := 'that account is not on this site';
    elsif exists (select 1 from public.monitor_records r where r.site_id = p_site and r.kind = 'person' and r.id <> p_id and r.body ->> 'account' = p_now ->> 'account') then v_no := 'that account is already linked to someone else'; end if;
  end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  return p_now || jsonb_build_object('name', public.monitor_words(p_now -> 'name'), 'type', case when public.monitor_blank(p_now -> 'type') then '"employee"' else p_now -> 'type' end, 'company', public.monitor_or(p_now -> 'company'), 'last', public.monitor_or(p_now -> 'last'),
    'shifts', public.monitor_names(p_now -> 'shifts'), 'away', coalesce((select jsonb_agg(jsonb_build_object('from', a -> 'from', 'to', a -> 'to') order by k) from jsonb_array_elements(case when jsonb_typeof(p_now -> 'away') = 'array' then p_now -> 'away' else '[]' end) with ordinality t (a, k)), '[]'),
    'account', public.monitor_or(p_now -> 'account'));
end $$;
revoke all on function public.monitor_keep_person(uuid, text, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.monitor_keep_need(p_id text, p_now jsonb) returns jsonb
language plpgsql immutable security definer set search_path = '' as $$
declare v_no text;
begin
  if p_now is null then return null; end if;
  if not public.monitor_said(p_now -> 'station', 70) then v_no := 'choose the machine';
  elsif coalesce(p_now -> 'work', 'null') not in ('"run"', '"set up"', '"repair"') then v_no := 'choose the kind of work';
  elsif p_id <> format('%s.%s', replace(p_now ->> 'work', 'set up', 'set-up'), p_now ->> 'station') then v_no := 'this id does not belong to that machine';
  elsif not public.monitor_names_ok(p_now -> 'certs', 60) then v_no := 'name each certificate once, in up to 60 characters';
  elsif p_now -> 'proof' is distinct from 'true' and p_now -> 'permit' is distinct from 'true' and jsonb_array_length(public.monitor_names(p_now -> 'certs')) = 0 then v_no := 'choose at least one thing to ask for, or remove it'; end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  return jsonb_build_object('station', p_now -> 'station', 'work', p_now -> 'work', 'proof', p_now -> 'proof' is not distinct from 'true', 'permit', p_now -> 'permit' is not distinct from 'true', 'certs', public.monitor_names(p_now -> 'certs'));
end $$;
revoke all on function public.monitor_keep_need(text, jsonb) from public, anon, authenticated;

create or replace function public.monitor_proof_says(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$ select jsonb_build_object('person', p -> 'person', 'what', p -> 'what', 'station', case when p -> 'what' is distinct from '"certificate"' then public.monitor_or(p -> 'station') end, 'cert', case when p ->> 'what' = 'certificate' then public.monitor_or(p -> 'cert') end,
  'ref', public.monitor_or(p -> 'ref'), 'from', public.monitor_or(p -> 'from'), 'until', public.monitor_or(p -> 'until')) $$;
revoke all on function public.monitor_proof_says(jsonb) from public, anon, authenticated;
create or replace function public.monitor_keep_proof(p_site uuid, p_was jsonb, p_now jsonb, p_who text, p_at bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_no text; v_state text := p_now ->> 'state'; v_old text := p_was ->> 'state'; v_same boolean := p_was is not null and public.monitor_proof_says(p_was) = public.monitor_proof_says(p_now); v_wait boolean := coalesce(p_now ->> 'state' = 'waiting', false); v_yes boolean := coalesce(p_now ->> 'state' = 'confirmed', false);
begin
  if p_now is null then
    if v_old is distinct from 'waiting' then raise exception 'a proof that was confirmed or withdrawn stays on record' using errcode = '22023'; end if;
    return null;
  end if;
  if p_was is not null and p_was -> 'person' is distinct from p_now -> 'person' then v_no := 'a proof stays with its person';
  elsif p_was is null or v_old = 'waiting' then
    if public.monitor_person(p_site, p_now ->> 'person') is null then v_no := 'that person is not on the list';
    elsif coalesce(p_now -> 'what', 'null') not in ('"run"', '"set up"', '"repair"', '"certificate"') then v_no := 'say what it shows';
    elsif p_now ->> 'what' = 'certificate' and not public.monitor_said(p_now -> 'cert', 60) then v_no := 'name the certificate, in up to 60 characters';
    elsif p_now ->> 'what' <> 'certificate' and not public.monitor_said(p_now -> 'station', 70) then v_no := 'choose the machine';
    elsif not public.monitor_said(p_now -> 'ref', 160) then v_no := 'say where it is kept, in up to 160 characters';
    elsif public.monitor_period_no(p_now) is not null then v_no := public.monitor_period_no(p_now);
    elsif p_now ->> 'from' > public.monitor_quote_today(p_site) then v_no := 'the day it was given is today or earlier';
    elsif v_wait then v_no := null;
    elsif p_was is null then v_no := 'it waits until someone confirms it';
    elsif not v_same then v_no := 'save it first, then confirm it';
    elsif v_yes then v_no := null;
    elsif v_state is distinct from 'withdrawn' then v_no := 'confirm it or withdraw it';
    elsif not public.monitor_said(p_now -> 'why', 200) then v_no := 'say why, in up to 200 characters'; end if;
  elsif v_old = 'withdrawn' then v_no := 'it was withdrawn: add another';
  elsif not v_same or v_state is distinct from 'withdrawn' then v_no := 'a confirmed proof does not change: withdraw it or add another';
  elsif not public.monitor_said(p_now -> 'why', 200) then v_no := 'say why, in up to 200 characters'; end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  return public.monitor_proof_says(p_now) || jsonb_build_object('state', v_state, 'why', case when v_state = 'withdrawn' then public.monitor_words(p_now -> 'why') end, 'addedBy', case when v_wait then to_jsonb(p_who) else p_was -> 'addedBy' end, 'addedAt', case when v_wait then to_jsonb(p_at) else p_was -> 'addedAt' end,
    'confirmedBy', case when v_yes then to_jsonb(p_who) else p_was -> 'confirmedBy' end, 'confirmedAt', case when v_yes then to_jsonb(p_at) else p_was -> 'confirmedAt' end, 'endedBy', case when not v_wait and not v_yes then p_who end, 'endedAt', case when not v_wait and not v_yes then p_at end);
end $$;
revoke all on function public.monitor_keep_proof(uuid, jsonb, jsonb, text, bigint) from public, anon, authenticated;

create or replace function public.monitor_permit_says(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$ select jsonb_build_object('person', p -> 'person', 'work', p -> 'work', 'station', public.monitor_or(p -> 'station'), 'from', public.monitor_or(p -> 'from'), 'until', public.monitor_or(p -> 'until'), 'other', p -> 'other' is not distinct from 'true') $$;
revoke all on function public.monitor_permit_says(jsonb) from public, anon, authenticated;
create or replace function public.monitor_keep_permit(p_site uuid, p_was jsonb, p_now jsonb, p_who text, p_at bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_no text; v_state text := p_now ->> 'state'; v_taken boolean := coalesce(p_now ->> 'state' = 'taken', false);
begin
  if p_now is null then v_no := 'a permission stays on record: take it back instead';
  elsif p_was is null then
    if public.monitor_person(p_site, p_now ->> 'person') is null then v_no := 'that person is not on the list';
    elsif coalesce(p_now -> 'work', 'null') not in ('"run"', '"set up"', '"repair"') then v_no := 'choose the kind of work';
    elsif not public.monitor_said(p_now -> 'station', 70) then v_no := 'choose the machine';
    elsif public.monitor_period_no(p_now) is not null then v_no := public.monitor_period_no(p_now);
    elsif v_state is distinct from 'given' then v_no := 'a new permission is given first'; end if;
  elsif p_was ->> 'state' = 'taken' then v_no := 'it was taken back: give another';
  elsif public.monitor_permit_says(p_was) <> public.monitor_permit_says(p_now) or not v_taken then v_no := 'a permission does not change: take it back or give another';
  elsif not public.monitor_said(p_now -> 'why', 200) then v_no := 'say why, in up to 200 characters'; end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  return public.monitor_permit_says(p_now) || jsonb_build_object('state', v_state, 'why', case when v_taken then public.monitor_words(p_now -> 'why') end, 'givenBy', case when p_was is null then to_jsonb(p_who) else p_was -> 'givenBy' end, 'givenAt', case when p_was is null then to_jsonb(p_at) else p_was -> 'givenAt' end,
    'takenBy', case when v_taken then p_who end, 'takenAt', case when v_taken then p_at end);
end $$;
revoke all on function public.monitor_keep_permit(uuid, jsonb, jsonb, text, bigint) from public, anon, authenticated;

create or replace function public.monitor_keep_turn(p_site uuid, p_id text, p_now jsonb, p_who text, p_at bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_no text; v_step int := case when public.monitor_whole(p_now -> 'step') and (p_now ->> 'step')::numeric between 1 and 100 then (p_now ->> 'step')::numeric::int end; v_station text; v_done boolean;
begin
  if p_now is null then return null; end if;
  if jsonb_typeof(p_now -> 'job') is distinct from 'string' or not public.monitor_whole(p_now -> 'step') or p_id is distinct from format('%s.%s', p_now ->> 'job', trim_scale((p_now ->> 'step')::numeric)) then v_no := 'this id does not belong to that step';
  else
    select o -> 'steps' -> (v_step - 1) ->> 'station' into v_station from (select p.body from public.monitor_plans p where p.site_id = p_site order by p.version desc limit 1) n, jsonb_array_elements(n.body -> 'orders') o
      where o ->> 'job' = p_now ->> 'job' and exists (select 1 from public.monitor_sites s, public.monitor_open_jobs(s.settings) j where s.id = p_site and j.id = p_now ->> 'job') limit 1;
    select r.state = 'done' into v_done from public.monitor_step_reports r where r.site_id = p_site and r.job = p_now ->> 'job' and r.step = v_step order by r.n desc limit 1;
    if v_station is null then v_no := 'that step is not in the plan';
    elsif v_done then v_no := 'this step is finished';
    elsif public.monitor_person(p_site, p_now ->> 'person') is null then v_no := 'that person is not on the list';
    elsif coalesce(public.monitor_quote_date(p_now ->> 'on') < public.monitor_quote_today(p_site), true) then v_no := 'give today or a later day';
    elsif not public.monitor_blank(p_now -> 'shift') and not public.monitor_said(p_now -> 'shift', 40) then v_no := 'give the shift in up to 40 characters';
    else v_no := public.monitor_may_not(p_site, p_now ->> 'person', p_now ->> 'beside', v_station, 'run', p_now ->> 'on', public.monitor_words(p_now -> 'shift')); end if;
  end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  return jsonb_build_object('job', p_now -> 'job', 'step', v_step, 'station', v_station, 'person', p_now -> 'person', 'on', p_now -> 'on', 'shift', public.monitor_or(p_now -> 'shift'), 'beside', case when not public.monitor_blank(p_now -> 'beside') then p_now -> 'beside' end, 'givenBy', p_who, 'givenAt', p_at);
end $$;
revoke all on function public.monitor_keep_turn(uuid, text, jsonb, text, bigint) from public, anon, authenticated;

create or replace function public.monitor_time_says(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$ select jsonb_build_object('person', p -> 'person', 'job', p -> 'job', 'step', p -> 'step', 'on', p -> 'on', 'hours', p -> 'hours', 'what', p -> 'what', 'note', nullif(public.monitor_words(p -> 'note'), ''), 'instead', case when not public.monitor_blank(p -> 'instead') then p -> 'instead' end) $$;
revoke all on function public.monitor_time_says(jsonb) from public, anon, authenticated;
create or replace function public.monitor_keep_time(p_site uuid, p_id text, p_was jsonb, p_now jsonb, p_who text, p_at bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_no text; v_state text := p_now ->> 'state'; v_sent boolean := coalesce(p_now ->> 'state' = 'sent', false); v jsonb := public.monitor_time_says(p_now); v_fix boolean := not public.monitor_blank(p_now -> 'instead'); o jsonb; v_hours numeric; v_day numeric;
  v_step int := case when public.monitor_whole(p_now -> 'step') and (p_now ->> 'step')::numeric between 1 and 100 then (p_now ->> 'step')::numeric::int end;
begin
  if p_now is null then
    if p_was ->> 'state' = 'approved' then raise exception 'approved hours stay on record: correct them with a new entry' using errcode = '22023'; end if;
    return null;
  end if;
  if jsonb_typeof(p_now -> 'hours') = 'number' then v_hours := (p_now ->> 'hours')::numeric; end if;
  if p_was ->> 'state' = 'approved' then v_no := 'approved hours do not change: correct them with a new entry';
  elsif p_was is not null and (p_was -> 'person', p_was -> 'job', p_was -> 'step', coalesce(p_was -> 'instead', 'null')) is distinct from (p_now -> 'person', p_now -> 'job', p_now -> 'step', coalesce(v -> 'instead', 'null')) then v_no := 'hours stay with their person and their step: write another entry';
  elsif p_was is not null and not v_sent then
    if p_was ->> 'state' = 'back' then v_no := 'these were sent back: they have to be sent again';
    elsif public.monitor_time_says(p_was) <> v then v_no := 'save them first, then approve them';
    elsif v_state = 'approved' then v_no := null;
    elsif v_state is distinct from 'back' then v_no := 'approve them or send them back';
    elsif not public.monitor_said(p_now -> 'why', 200) then v_no := 'say why, in up to 200 characters'; end if;
  elsif not v_sent then v_no := 'hours are sent first, then approved';
  elsif public.monitor_person(p_site, p_now ->> 'person') is null then v_no := 'that person is not on the list';
  elsif v_step is null or not exists (select 1 from public.monitor_plans p, jsonb_array_elements(p.body -> 'orders') x where p.site_id = p_site and x -> 'job' = p_now -> 'job' and x -> 'steps' -> (v_step - 1) is not null) then v_no := 'that step is not in a released plan';
  elsif not exists (select 1 from public.monitor_step_reports r where r.site_id = p_site and r.job = p_now ->> 'job' and r.step = v_step and r.began is not null) then v_no := 'start this step first';
  elsif coalesce(p_now -> 'what', 'null') not in ('"work"', '"set-up"', '"rework"') then v_no := 'say what the time was for';
  elsif coalesce(public.monitor_quote_date(p_now ->> 'on') > public.monitor_quote_today(p_site), true) then v_no := 'give the day, today or earlier';
  elsif not coalesce((v_hours > 0 or v_fix and v_hours = 0) and v_hours <= 24 and v_hours % 0.01 = 0, false) then v_no := 'give the hours, above 0 and up to 24, to two decimals at most';
  elsif public.monitor_typed(p_now -> 'note') > 200 then v_no := 'keep the note to 200 characters';
  else
    if v_fix then
      select r.body into o from public.monitor_records r where r.site_id = p_site and r.kind = 'time' and r.id = p_now ->> 'instead' and r.id <> p_id;
      if (o ->> 'state', o -> 'person', o -> 'job', o -> 'step') is distinct from ('approved', p_now -> 'person', p_now -> 'job', p_now -> 'step') then v_no := 'only approved hours of theirs at this step are corrected like that';
      elsif exists (select 1 from public.monitor_records r where r.site_id = p_site and r.kind = 'time' and r.id <> p_id and r.body -> 'instead' = p_now -> 'instead') then v_no := 'those hours are being corrected already';
      elsif public.monitor_typed(p_now -> 'note') = 0 then v_no := 'say what was wrong with them, in up to 200 characters'; end if;
    end if;
    if v_no is null then
      select coalesce(sum((r.body ->> 'hours')::numeric), 0) into v_day from public.monitor_records r where r.site_id = p_site and r.kind = 'time' and r.id <> p_id and r.body ->> 'person' = p_now ->> 'person' and r.body ->> 'on' = p_now ->> 'on' and r.body ->> 'state' <> 'back' and r.id is distinct from v ->> 'instead'
        and not exists (select 1 from public.monitor_records c where c.site_id = p_site and c.kind = 'time' and c.id <> p_id and c.body ->> 'person' = p_now ->> 'person' and c.body ->> 'state' = 'approved' and c.body ->> 'instead' = r.id);
      if v_day + v_hours > 24 then v_no := 'that is more than 24 hours for them on that day'; end if;
    end if;
  end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  return v || jsonb_build_object('state', v_state, 'why', case when v_state = 'back' then public.monitor_words(p_now -> 'why') end, 'sentBy', case when v_sent then to_jsonb(p_who) else p_was -> 'sentBy' end, 'sentAt', case when v_sent then to_jsonb(p_at) else p_was -> 'sentAt' end,
    'decidedBy', case when not v_sent then p_who end, 'decidedAt', case when not v_sent then p_at end);
end $$;
revoke all on function public.monitor_keep_time(uuid, text, jsonb, jsonb, text, bigint) from public, anon, authenticated;

-- ---- Every way in ------------------------------------------------------------------------------------------------------------
-- Who it is comes first, so nobody learns from a refusal what they may not see. The site's row is held: a start waits for a permission that is being taken back.
create or replace function public.monitor_guard_people() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_site uuid := case when tg_op = 'DELETE' then old.site_id else new.site_id end; v_kind text := case when tg_op = 'DELETE' then old.kind else new.kind end;
  v_was jsonb := case when tg_op = 'INSERT' then null else old.body end; v_now jsonb := case when tg_op = 'DELETE' then null else new.body end; v_who text; v_at bigint := floor(extract(epoch from clock_timestamp())); v_me text;
begin
  if auth.uid() is not null and not public.monitor_sees_costs(v_site) then
    v_me := public.monitor_own_person(v_site);
    if v_me is null or not coalesce(case when v_kind = 'turn' then true when v_kind in ('proof', 'time') then coalesce(v_was ->> 'state', 'waiting') in ('waiting', 'sent', 'back') and coalesce(v_now ->> 'state', 'waiting') in ('waiting', 'sent') end
      and (v_was is null or v_was ->> 'person' = v_me) and (v_now is null or v_now ->> 'person' = v_me), false) then
      perform public.monitor_team_allow(v_site, array['owner', 'manager']);
    else perform public.monitor_team_allow(v_site, array['owner', 'manager', 'technician']); end if;
  end if;
  perform 1 from public.monitor_sites s where s.id = v_site for no key update;
  if not found then return case when tg_op = 'DELETE' then old else new end; end if;   -- the site itself is being removed
  v_who := case when auth.uid() is null then 'Halberd' else public.monitor_member_name() end;
  v_now := case v_kind when 'person' then public.monitor_keep_person(v_site, case when tg_op = 'DELETE' then old.id else new.id end, v_was, v_now) when 'need' then public.monitor_keep_need(new.id, v_now) when 'proof' then public.monitor_keep_proof(v_site, v_was, v_now, v_who, v_at)
    when 'permit' then public.monitor_keep_permit(v_site, v_was, v_now, v_who, v_at) when 'turn' then public.monitor_keep_turn(v_site, new.id, v_now, v_who, v_at) else public.monitor_keep_time(v_site, case when tg_op = 'DELETE' then old.id else new.id end, v_was, v_now, v_who, v_at) end;
  if tg_op = 'DELETE' then return old; end if;
  new.body := v_now;
  return new;
end $$;
revoke all on function public.monitor_guard_people() from public, anon, authenticated;
drop trigger if exists monitor_guard_people on public.monitor_records;
create trigger monitor_guard_people before insert or update of body on public.monitor_records
  for each row when (new.kind in ('person', 'need', 'proof', 'permit', 'turn', 'time')) execute function public.monitor_guard_people();
drop trigger if exists monitor_guard_people_gone on public.monitor_records;
create trigger monitor_guard_people_gone before delete on public.monitor_records
  for each row when (old.kind in ('person', 'need', 'proof', 'permit', 'turn', 'time')) execute function public.monitor_guard_people();
