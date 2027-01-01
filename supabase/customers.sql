-- Customers, the people to reach at them, and the orders they were sent. Run after records.sql and holds.sql. Safe to re-run.
-- monitor/customers.mjs keeps the same rules for demos; supabase/tests/customers-same.mjs puts the same requests to both.
--
-- All three are records (records.sql). A customer keeps every spelling of its name, and no spelling belongs to two. One joined to another
-- stays as it was, so they can be taken apart. An order marked sent is kept here in the same step, with its dates, because the list of
-- orders is short and drops the oldest: nobody can write one, or change one, by hand. A contact's details are personal: the log of
-- changes says who changed one and when, and never what it held, so removing one removes it.

do $$ begin
  if to_regprocedure('public.monitor_trim(text)') is null then raise exception 'run supabase/records.sql and holds.sql first, then this file'; end if;
end $$;

-- A name as it is kept: text with nothing round it, 1 to 60 characters.
create or replace function public.monitor_customer_name_ok(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'string' and p #>> '{}' = public.monitor_trim(p #>> '{}') and char_length(p #>> '{}') between 1 and 60
$$;
revoke all on function public.monitor_customer_name_ok(jsonb) from public, anon, authenticated;

create or replace function public.monitor_guard_customers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_site uuid := case when tg_op = 'DELETE' then old.site_id else new.site_id end; v_kind text := case when tg_op = 'DELETE' then old.kind else new.kind end;
  v_id text := case when tg_op = 'DELETE' then old.id else new.id end; v_name text; v_at text; v_no text; v_n text; b jsonb;
begin
  -- One change at a time on a site, so two people can't give one name to two customers.
  perform 1 from public.monitor_sites s where s.id = v_site for no key update;
  if not found then return case when tg_op = 'DELETE' then old else new end; end if;   -- the site itself is being removed
  if v_kind = 'sent' then
    if pg_trigger_depth() < 2 then raise exception 'an order is kept as sent when it is marked sent, not by hand' using errcode = '42501'; end if;
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if v_kind = 'contact' then
    if tg_op = 'DELETE' then return old; end if;
    b := new.body;
    if not exists (select 1 from public.monitor_records c where c.site_id = v_site and c.kind = 'customer' and c.id = b ->> 'customer') then v_no := 'that customer was not found';
    elsif char_length(public.monitor_trim(b ->> 'name')) not between 1 and 80 then v_no := 'give a name, in up to 80 characters';
    elsif char_length(public.monitor_trim(b ->> 'role')) > 60 then v_no := 'a role can be up to 60 characters';
    elsif char_length(public.monitor_trim(b ->> 'email')) > 120 or public.monitor_trim(b ->> 'email') <> '' and public.monitor_trim(b ->> 'email') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then v_no := 'that is not an email address';
    elsif char_length(public.monitor_trim(b ->> 'phone')) > 40 then v_no := 'a phone number can be up to 40 characters'; end if;
    if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
    new.body := jsonb_build_object('customer', b ->> 'customer', 'name', public.monitor_trim(b ->> 'name'), 'role', public.monitor_trim(b ->> 'role'), 'email', public.monitor_trim(b ->> 'email'), 'phone', public.monitor_trim(b ->> 'phone'));
    return new;
  end if;

  select c.body ->> 'name' into v_at from public.monitor_records c where c.site_id = v_site and c.kind = 'customer' and c.body -> 'joined' ? v_id limit 1;
  if found then raise exception '% is joined to %: change it there', case when tg_op = 'INSERT' then 'This' else old.body ->> 'name' end, v_at using errcode = '22023'; end if;
  if tg_op = 'DELETE' then
    if jsonb_array_length(old.body -> 'joined') > 0 then v_no := 'take apart the customers joined to it first';
    elsif exists (select 1 from public.monitor_records c where c.site_id = v_site and c.kind = 'contact' and c.body ->> 'customer' = v_id) then v_no := 'remove its contacts first'; end if;
    if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
    return old;
  end if;
  b := new.body || jsonb_build_object('terms', coalesce(nullif(new.body -> 'terms', 'null'), '""'), 'joined', coalesce(nullif(new.body -> 'joined', 'null'), '[]'));
  if public.monitor_customer_name_ok(b -> 'name') is not true then v_no := 'give the customer a name, in up to 60 characters';
  elsif jsonb_typeof(b -> 'names') is distinct from 'array' or jsonb_array_length(case when jsonb_typeof(b -> 'names') = 'array' then b -> 'names' else '[]' end) > 20
    or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(b -> 'names') = 'array' then b -> 'names' else '[]' end) n group by n having count(*) > 1 or public.monitor_customer_name_ok(n) is not true) then
    v_no := 'a customer can have up to 20 names, of up to 60 characters each';
  elsif not b -> 'names' ? (b ->> 'name') then v_no := 'a customer''s own name has to be among its names';
  elsif jsonb_typeof(b -> 'terms') <> 'string' or char_length(b ->> 'terms') > 200 then v_no := 'terms can be up to 200 characters'; end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  select n.name, c.body ->> 'name' into v_name, v_at from jsonb_array_elements_text(b -> 'names') with ordinality n(name, k)
    join public.monitor_records c on c.site_id = v_site and c.kind = 'customer' and c.id <> v_id and c.body -> 'names' ? n.name order by n.k limit 1;
  if found then raise exception '% is already a name of %', v_name, v_at using errcode = '22023'; end if;
  if jsonb_typeof(b -> 'joined') <> 'array' or jsonb_array_length(case when jsonb_typeof(b -> 'joined') = 'array' then b -> 'joined' else '[]' end) > 20
    or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(b -> 'joined') = 'array' then b -> 'joined' else '[]' end) j group by j having count(*) > 1 or jsonb_typeof(j) <> 'string') then
    raise exception 'up to 20 customers can be joined to one' using errcode = '22023'; end if;
  for v_n in select j from jsonb_array_elements_text(b -> 'joined') j loop
    if v_n = v_id then raise exception 'a customer can not be joined to itself' using errcode = '22023'; end if;
    select c.body ->> 'name' into v_name from public.monitor_records c where c.site_id = v_site and c.kind = 'customer' and c.id = v_n;
    if not found then raise exception 'the customer to join was not found' using errcode = '22023'; end if;
    select c.body ->> 'name' into v_at from public.monitor_records c where c.site_id = v_site and c.kind = 'customer' and c.id <> v_id and c.body -> 'joined' ? v_n limit 1;
    if found then raise exception '% is already joined to %', v_name, v_at using errcode = '22023'; end if;
  end loop;
  new.body := jsonb_build_object('name', b ->> 'name', 'names', b -> 'names', 'terms', public.monitor_trim(b ->> 'terms'), 'joined', b -> 'joined');
  return new;
end $$;
revoke all on function public.monitor_guard_customers() from public, anon, authenticated;
drop trigger if exists monitor_guard_customers_kept on public.monitor_records;
create trigger monitor_guard_customers_kept before insert or update of body on public.monitor_records
  for each row when (new.kind in ('customer', 'contact', 'sent')) execute function public.monitor_guard_customers();
drop trigger if exists monitor_guard_customers_removed on public.monitor_records;
create trigger monitor_guard_customers_removed before delete on public.monitor_records
  for each row when (old.kind in ('customer', 'contact', 'sent')) execute function public.monitor_guard_customers();

-- ---- A contact's details are never in the log ------------------------------------------------------------------------
create or replace function public.monitor_log_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.body := case when new.body is null then null else '{"kept": "not written here: personal"}'::jsonb end;
  return new;
end $$;
revoke all on function public.monitor_log_contact() from public, anon, authenticated;
drop trigger if exists monitor_log_contact on public.monitor_record_log;
create trigger monitor_log_contact before insert on public.monitor_record_log for each row when (new.kind = 'contact') execute function public.monitor_log_contact();

-- ---- An order marked sent ---------------------------------------------------------------------------------------------
-- What is kept of one, or null when it is not sent, or can't be kept: an odd one never stops the settings from saving.
create or replace function public.monitor_sent_record(j jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(j -> 'sent' -> 'at') = 'number' and j ->> 'id' ~ '^[A-Za-z0-9._:-]{1,80}$' then jsonb_build_object(
    'name', left(j ->> 'name', 200), 'customer', left(public.monitor_trim(j ->> 'customer'), 200), 'qty', case when jsonb_typeof(j -> 'qty') = 'number' then j -> 'qty' end,
    'due', case when j ->> 'due' ~ '^\d{4}-\d\d-\d\d$' then j ->> 'due' end, 'sentAt', floor((j -> 'sent' ->> 'at')::numeric), 'sentBy', left(j -> 'sent' ->> 'by', 80)) end
$$;
revoke all on function public.monitor_sent_record(jsonb) from public, anon, authenticated;

create or replace function public.monitor_keep_sent() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb; b jsonb; v_rev int; v_who text := case when auth.uid() is null then 'Halberd' else public.monitor_member_name() end;
begin
  for j in select x from jsonb_array_elements(case when jsonb_typeof(new.settings -> 'jobs') = 'array' then new.settings -> 'jobs' else '[]' end) x loop
    b := public.monitor_sent_record(j);
    if b is not null then
      insert into public.monitor_records as r (site_id, kind, id, body, who, user_id) values (new.id, 'sent', j ->> 'id', b, v_who, auth.uid())
        on conflict (site_id, kind, id) do update set body = excluded.body, rev = r.rev + 1, who = excluded.who, user_id = excluded.user_id, at = now() where r.body is distinct from excluded.body returning r.rev into v_rev;
    else
      delete from public.monitor_records r where r.site_id = new.id and r.kind = 'sent' and r.id = j ->> 'id' returning r.rev + 1 into v_rev;
    end if;
    if found then insert into public.monitor_record_log (site_id, kind, id, rev, body, who, user_id) values (new.id, 'sent', j ->> 'id', v_rev, b, v_who, auth.uid()); end if;
  end loop;
  return null;
end $$;
revoke all on function public.monitor_keep_sent() from public, anon, authenticated;
drop trigger if exists monitor_keep_sent on public.monitor_sites;
create trigger monitor_keep_sent after update of settings on public.monitor_sites
  for each row when (old.settings -> 'jobs' is distinct from new.settings -> 'jobs') execute function public.monitor_keep_sent();
-- Those marked sent before this was run, once. Written past the guard, which only lets the trigger above write one.
alter table public.monitor_records disable trigger monitor_guard_customers_kept;
insert into public.monitor_records (site_id, kind, id, body, who)
  select distinct on (s.id, j ->> 'id') s.id, 'sent', j ->> 'id', public.monitor_sent_record(j), 'Halberd'
  from public.monitor_sites s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.settings -> 'jobs') = 'array' then s.settings -> 'jobs' else '[]' end) j
  where public.monitor_sent_record(j) is not null
  on conflict do nothing;
alter table public.monitor_records enable trigger monitor_guard_customers_kept;

-- ---- A customer's history ------------------------------------------------------------------------------------------------
create or replace function public.monitor_customer_history(p_site uuid, p_ids text[])
returns table (id text, rev int, body jsonb, by text, at bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  return query select l.id, l.rev, l.body, l.who, extract(epoch from l.at)::bigint from public.monitor_record_log l
    where l.site_id = p_site and l.kind = 'customer' and l.id = any(p_ids) order by l.n desc limit 300;
end $$;
revoke all on function public.monitor_customer_history(uuid, text[]) from public, anon;
grant execute on function public.monitor_customer_history(uuid, text[]) to authenticated;
