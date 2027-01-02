-- Records the newer pages keep (stock, inspections, approvals and so on), one row each. Run after activity.sql. Safe to re-run.
--
-- The site settings are saved whole, so when two people save at once the last one wins. A record here is saved on its own,
-- and a save made from an old copy is refused with the name of whoever changed it. Members reach the table only through the
-- functions below; who and when come from the signed-in user. Every version is kept in monitor_record_log, which nobody
-- can edit. Kinds in monitor_record_fixed() can be added but never changed or removed: a decision stays as it was made.

create table if not exists public.monitor_records (
  site_id uuid not null references public.monitor_sites (id) on delete cascade,
  kind    text not null check (kind ~ '^[a-z][a-z-]{1,30}$'),
  id      text not null check (id ~ '^[A-Za-z0-9._:-]{1,80}$'),
  body    jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 16000),
  rev     int not null default 1,
  who     text not null,
  user_id uuid references auth.users (id) on delete set null,
  at      timestamptz not null default now(),
  primary key (site_id, kind, id)
);
alter table public.monitor_records enable row level security;
revoke all on public.monitor_records from anon, authenticated;

create table if not exists public.monitor_record_log (
  n       bigint generated always as identity primary key,
  site_id uuid not null references public.monitor_sites (id) on delete cascade,
  kind    text not null,
  id      text not null,
  rev     int not null,
  body    jsonb,                     -- null: removed
  who     text not null,
  user_id uuid references auth.users (id) on delete set null,
  at      timestamptz not null default now()
);
create index if not exists monitor_record_log_one on public.monitor_record_log (site_id, kind, id, n);
alter table public.monitor_record_log enable row level security;
revoke all on public.monitor_record_log from anon, authenticated;

create or replace function public.monitor_record_fixed() returns text[]
language sql immutable set search_path = '' as $$ select array['approval', 'stock-move', 'acceptance'] $$;
revoke all on function public.monitor_record_fixed() from public, anon, authenticated;

create or replace function public.monitor_list_records(p_site uuid, p_kinds text[])
returns table (kind text, id text, body jsonb, rev int, by text, at bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_costs boolean := true; v_me text; v_looks boolean := false;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  -- Once the roles are on (team.sql), prices and the factory's costs go to an owner and a manager only.
  if to_regprocedure('public.monitor_sees_costs(uuid)') is not null then execute 'select public.monitor_sees_costs($1)' into v_costs using p_site; end if;
  -- Someone's proof, permissions and hours go to an owner, a manager and that person. Without people.sql nobody is known to be that person. Who has which account
  -- is an owner's or a manager's to see, and a viewer sees neither days away nor who works until when.
  if v_costs is not true then
    if to_regprocedure('public.monitor_own_person(uuid)') is not null then execute 'select public.monitor_own_person($1)' into v_me using p_site; end if;
    execute 'select public.monitor_role($1) = ''viewer''' into v_looks using p_site;
  end if;
  return query select r.kind, r.id, case when r.kind = 'person' and v_costs is not true and r.id is distinct from v_me then r.body - 'account' - (case when v_looks is not false then array['away', 'last', 'company', 'type'] else '{}' end) when r.kind = 'part' and v_costs is not true then r.body - 'price' when r.kind = 'purchase' and v_costs is not true then r.body - 'offer' - 'chose' else r.body end, r.rev, r.who, extract(epoch from r.at)::bigint
    from public.monitor_records r where r.site_id = p_site and r.kind = any(p_kinds) and (v_costs or r.kind not in ('cost', 'agreement', 'case', 'offer', 'budget', 'invoice'))
      and (v_costs or r.kind not in ('proof', 'permit', 'time') or coalesce(r.body ->> 'person' = v_me, false)) order by r.at desc, r.id;
end $$;
revoke all on function public.monitor_list_records(uuid, text[]) from public, anon;
grant execute on function public.monitor_list_records(uuid, text[]) to authenticated;

-- The same, whole, in one answer. Supabase cuts an answer made of rows at its limit (1,000 unless a project changes it) and the page
-- is not told, so a stock count past it would be wrong and look right. One answer is also one moment: nothing is missed or read twice
-- because someone saved meanwhile. It runs as the person asking, so the rules are those of monitor_list_records.
create or replace function public.monitor_read_records(p_site uuid, p_kinds text[]) returns json
language sql stable set search_path = '' as $$ select coalesce(json_agg(r), '[]'::json) from public.monitor_list_records(p_site, p_kinds) r $$;
revoke all on function public.monitor_read_records(uuid, text[]) from public, anon;
grant execute on function public.monitor_read_records(uuid, text[]) to authenticated;

-- How many of one kind a site can keep. Stock moves, deliveries, checks, steps given and hours are added every day and never taken out: at 50 a day, 50,000 is nearly four years.
create or replace function public.monitor_record_most(p_kind text) returns int
language sql immutable set search_path = '' as $$ select case when p_kind in ('stock-move', 'inspection', 'receipt', 'turn', 'time') then 50000 else 5000 end $$;
revoke all on function public.monitor_record_most(text) from public, anon, authenticated;

-- Adds (p_rev 0) or changes one record, given the version it was made from.
create or replace function public.monitor_save_record(p_site uuid, p_kind text, p_id text, p_body jsonb, p_rev int default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_old public.monitor_records; v_new public.monitor_records; v_who text := public.monitor_member_name();
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  if (select count(*) from public.monitor_record_log l where l.site_id = p_site and l.at > now() - interval '1 minute') >= 600 then
    raise exception 'too many changes at once: try again shortly' using errcode = '54000';
  end if;
  select * into v_old from public.monitor_records r where r.site_id = p_site and r.kind = p_kind and r.id = p_id for update;
  if found then
    if p_kind = any(public.monitor_record_fixed()) then raise exception 'this record can not be changed' using errcode = '42501'; end if;
    if v_old.rev <> coalesce(p_rev, 0) then raise exception 'changed by %', v_old.who using errcode = '40001'; end if;
    update public.monitor_records r set body = p_body, rev = r.rev + 1, who = v_who, user_id = auth.uid(), at = now()
      where r.site_id = p_site and r.kind = p_kind and r.id = p_id returning * into v_new;
  else
    if coalesce(p_rev, 0) <> 0 then raise exception 'this record was removed' using errcode = '40001'; end if;
    if (select count(*) from public.monitor_records r where r.site_id = p_site and r.kind = p_kind) >= public.monitor_record_most(p_kind) then
      raise exception 'this list is full' using errcode = '54000'; end if;
    begin
      insert into public.monitor_records (site_id, kind, id, body, who, user_id) values (p_site, p_kind, p_id, p_body, v_who, auth.uid()) returning * into v_new;
    exception when unique_violation then raise exception 'changed by someone else' using errcode = '40001'; end;
  end if;
  insert into public.monitor_record_log (site_id, kind, id, rev, body, who, user_id) values (p_site, p_kind, p_id, v_new.rev, v_new.body, v_who, auth.uid());   -- as it was kept, not as it was sent (holds.sql)
  return jsonb_build_object('rev', v_new.rev, 'by', v_new.who, 'at', extract(epoch from v_new.at)::bigint);
end $$;
revoke all on function public.monitor_save_record(uuid, text, text, jsonb, int) from public, anon;
grant execute on function public.monitor_save_record(uuid, text, text, jsonb, int) to authenticated;

create or replace function public.monitor_remove_record(p_site uuid, p_kind text, p_id text, p_rev int) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old public.monitor_records;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  if p_kind = any(public.monitor_record_fixed()) then raise exception 'this record can not be removed' using errcode = '42501'; end if;
  select * into v_old from public.monitor_records r where r.site_id = p_site and r.kind = p_kind and r.id = p_id for update;
  if not found then return; end if;
  if v_old.rev <> coalesce(p_rev, 0) then raise exception 'changed by %', v_old.who using errcode = '40001'; end if;
  delete from public.monitor_records r where r.site_id = p_site and r.kind = p_kind and r.id = p_id;
  insert into public.monitor_record_log (site_id, kind, id, rev, body, who, user_id) values (p_site, p_kind, p_id, v_old.rev + 1, null, public.monitor_member_name(), auth.uid());
end $$;
revoke all on function public.monitor_remove_record(uuid, text, text, int) from public, anon;
grant execute on function public.monitor_remove_record(uuid, text, text, int) to authenticated;
