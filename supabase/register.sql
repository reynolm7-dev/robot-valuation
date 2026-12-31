-- The register of machines: each machine's own Halberd ID, given once and never used again, and what the readers have called
-- it. Run after records.sql and before team.sql. Safe to re-run. Rules and names are those of monitor/register-change.mjs.
--
-- * A serial number belongs to a controller, which can be replaced. So it is linked to a machine for a time, not used as its
--   ID: a new controller or a move keeps one history, and a new machine starts its own.
-- * In one source (the robots' own controllers, or one gateway connector) a name points at one machine at a time.
-- * Uploads are never changed or refused by this. A reading whose name nobody linked waits: it is stored as it came, and
--   belongs to the machine as soon as a person links the name.
-- * Nothing here is ever deleted: a machine is retired, a link ends or is marked wrong. Only deleting the site takes it.
-- * A site with no machine in its register works as it did before.
-- To undo: build the app with HALBERD_REGISTER=0. The tables can stay, as nothing else writes to them.

create table if not exists public.monitor_machines (
  id       text primary key check (id ~ '^HM-[2-9A-HJ-NP-Z]{8}$'),
  site_id  uuid not null references public.monitor_sites (id) on delete cascade,
  name     text not null check (char_length(name) between 1 and 80),
  kind     text not null default '' check (char_length(kind) <= 40),
  maker    text not null default '' check (char_length(maker) <= 80),
  model    text not null default '' check (char_length(model) <= 80),
  serial   text not null default '' check (char_length(serial) <= 80),   -- the machine's own plate, not its controller's
  alias    text not null check (char_length(alias) between 1 and 120),    -- what its page address and settings use
  state    text not null default 'draft' check (state in ('draft', 'commissioned', 'active', 'retired')),
  replaces text references public.monitor_machines (id),
  rev      int not null default 1,
  who      text not null,
  at       timestamptz not null default now(),
  n        bigint generated always as identity,
  unique (site_id, alias)
);
create table if not exists public.monitor_machine_links (
  id         bigint generated always as identity primary key,
  site_id    uuid not null references public.monitor_sites (id) on delete cascade,
  machine_id text not null references public.monitor_machines (id) on delete cascade,
  source     text not null check (char_length(source) between 1 and 80),
  name       text not null check (char_length(name) <= 120),   -- '' is a reader that gave no name
  from_at    timestamptz,                                       -- null: ever
  to_at      timestamptz,                                       -- null: still
  wrong      boolean not null default false,
  who        text not null,
  at         timestamptz not null default now(),
  check (from_at is null or to_at is null or to_at >= from_at)
);
create unique index if not exists monitor_machine_links_one on public.monitor_machine_links (site_id, source, name) where to_at is null and not wrong;
create index if not exists monitor_machine_links_machine on public.monitor_machine_links (machine_id);
create table if not exists public.monitor_machine_places (
  id         bigint generated always as identity primary key,
  site_id    uuid not null references public.monitor_sites (id) on delete cascade,
  machine_id text not null references public.monitor_machines (id) on delete cascade,
  place      text not null check (char_length(place) between 1 and 80),
  from_at    timestamptz not null default now(),
  to_at      timestamptz,
  who        text not null
);
create unique index if not exists monitor_machine_places_one on public.monitor_machine_places (machine_id) where to_at is null;
-- Every change, as it was asked for and by whom.
create table if not exists public.monitor_machine_log (
  n bigint generated always as identity primary key,
  site_id uuid not null references public.monitor_sites (id) on delete cascade,
  machine_id text not null, rev int not null, change jsonb not null, who text not null,
  user_id uuid references auth.users (id) on delete set null, at timestamptz not null default now()
);
create index if not exists monitor_machine_log_site on public.monitor_machine_log (site_id, n desc);
alter table public.monitor_machines enable row level security;
alter table public.monitor_machine_links enable row level security;
alter table public.monitor_machine_places enable row level security;
alter table public.monitor_machine_log enable row level security;
revoke all on public.monitor_machines, public.monitor_machine_links, public.monitor_machine_places, public.monitor_machine_log from anon, authenticated;
-- For monitor/pull.mjs: a weekly report follows a robot through a new controller.
grant select on public.monitor_machines, public.monitor_machine_links to service_role;

-- Holds whoever asks, the server's own key too: no row goes while its site stands, and an ID or site never changes.
create or replace function public.monitor_register_keeps() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.monitor_sites s where s.id = old.site_id) then raise exception 'the register keeps every machine: retire it instead' using errcode = '42501'; end if;
    return old;
  end if;
  if new.id is distinct from old.id or new.site_id is distinct from old.site_id then raise exception 'a machine keeps its ID and its site' using errcode = '42501'; end if;
  return new;
end $$;
revoke all on function public.monitor_register_keeps() from public, anon, authenticated;
drop trigger if exists monitor_register_keeps on public.monitor_machines;
create trigger monitor_register_keeps before update or delete on public.monitor_machines for each row execute function public.monitor_register_keeps();
drop trigger if exists monitor_register_keeps on public.monitor_machine_links;
create trigger monitor_register_keeps before update or delete on public.monitor_machine_links for each row execute function public.monitor_register_keeps();
drop trigger if exists monitor_register_keeps on public.monitor_machine_places;
create trigger monitor_register_keeps before update or delete on public.monitor_machine_places for each row execute function public.monitor_register_keeps();
create or replace function public.monitor_register_log_keeps() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.monitor_sites s where s.id = old.site_id) then raise exception 'the log of the register is never changed' using errcode = '42501'; end if;
  return old;
end $$;
revoke all on function public.monitor_register_log_keeps() from public, anon, authenticated;
drop trigger if exists monitor_register_log_keeps on public.monitor_machine_log;
create trigger monitor_register_log_keeps before delete on public.monitor_machine_log for each row execute function public.monitor_register_log_keeps();

-- Eight letters and digits, none that can be taken for another, from the server's own randomness.
create or replace function public.monitor_new_machine_id() returns text
language plpgsql volatile set search_path = '' as $$
declare v text; b bytea; a constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
begin
  loop
    b := sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')); v := 'HM-';
    for i in 0..7 loop v := v || substr(a, get_byte(b, i) % 32 + 1, 1); end loop;
    exit when not exists (select 1 from public.monitor_machines m where m.id = v);
  end loop;
  return v;
end $$;
revoke all on function public.monitor_new_machine_id() from public, anon, authenticated;

-- Checks a member may change the register now, and holds the site's register until the change is done.
create or replace function public.monitor_register_gate(p_site uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('monitor_register|' || p_site::text, 0));
  if (select count(*) from public.monitor_machine_log l where l.site_id = p_site and l.at > now() - interval '1 minute') >= 300 then
    raise exception 'too many changes at once: try again shortly' using errcode = '54000';
  end if;
end $$;
revoke all on function public.monitor_register_gate(uuid) from public, anon, authenticated;

-- When a change happened: now unless given, never in the future.
create or replace function public.monitor_register_when(p jsonb) returns timestamptz
language plpgsql stable set search_path = '' as $$
declare t timestamptz;
begin
  if p is null or jsonb_typeof(p) = 'null' then return now(); end if;
  if jsonb_typeof(p) <> 'number' or (p #>> '{}')::numeric not between 0 and 32503680000 then raise exception 'say when' using errcode = '22023'; end if;
  t := to_timestamp(floor((p #>> '{}')::numeric)::double precision);
  if t > now() + interval '1 minute' then raise exception 'that time is in the future' using errcode = '22023'; end if;
  return t;
end $$;
revoke all on function public.monitor_register_when(jsonb) from public, anon, authenticated;

create or replace function public.monitor_register_link(p_site uuid, p_machine text, p_link jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.monitor_machines; had public.monitor_machine_links; v_other text; v_from timestamptz; v_at timestamptz := public.monitor_register_when(p_link -> 'at');
  v_source text := btrim(coalesce(p_link ->> 'source', '')); v_name text := btrim(coalesce(p_link ->> 'name', '')); v_instead boolean := coalesce(p_link ->> 'instead', '') = 'true';
begin
  select * into m from public.monitor_machines x where x.site_id = p_site and x.id = p_machine;
  if m.state = 'retired' then raise exception 'this machine is retired' using errcode = '22023'; end if;
  if v_source = '' then raise exception 'say where the name comes from' using errcode = '22023'; end if;
  if char_length(v_source) > 80 then raise exception 'that is too long: 80 characters at most' using errcode = '22001'; end if;
  if char_length(v_name) > 120 then raise exception 'that is too long: 120 characters at most' using errcode = '22001'; end if;
  select x.name into v_other from public.monitor_machine_links l join public.monitor_machines x on x.id = l.machine_id
   where l.site_id = p_site and l.source = v_source and l.name = v_name and l.to_at is null and not l.wrong;
  if found then raise exception 'this name is already linked to %', v_other using errcode = '23505'; end if;
  -- A name used elsewhere before starts here where that ended. One put in place of another starts at the swap.
  select max(l.to_at) into v_from from public.monitor_machine_links l where l.site_id = p_site and l.source = v_source and l.name = v_name and not l.wrong;
  select * into had from public.monitor_machine_links l where l.machine_id = m.id and l.source = v_source and l.to_at is null and not l.wrong order by l.id limit 1;
  if found and not v_instead and v_source = 'controller' then raise exception 'this machine already has a controller: say that this one took its place' using errcode = '22023'; end if;
  if found and v_instead then
    if v_at < had.from_at then raise exception 'that is before the one it had was put in' using errcode = '22023'; end if;
    -- Readings come in whole hours, so the hour of a change belongs to both sides of it.
    update public.monitor_machine_links set to_at = date_trunc('hour', v_at, 'UTC') + interval '1 hour' where id = had.id;
    v_from := greatest(v_from, date_trunc('hour', v_at, 'UTC'));
  end if;
  if v_source = 'controller' and v_name <> '' and m.alias = m.id
     and not exists (select 1 from public.monitor_machine_links l where l.machine_id = m.id and l.source = 'controller' and not l.wrong)
     and not exists (select 1 from public.monitor_machines x where x.site_id = p_site and x.alias = v_name) then
    update public.monitor_machines set alias = v_name where id = m.id;
  end if;
  insert into public.monitor_machine_links (site_id, machine_id, source, name, from_at, who) values (p_site, m.id, v_source, v_name, v_from, public.monitor_member_name());
  update public.monitor_machines set state = 'active' where id = m.id and state = 'draft';
end $$;
revoke all on function public.monitor_register_link(uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.monitor_register_retire(p_machine text, p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select state from public.monitor_machines where id = p_machine) = 'retired' then raise exception 'this machine is already retired' using errcode = '22023'; end if;
  if exists (select 1 from public.monitor_machine_links l where l.machine_id = p_machine and l.to_at is null and l.from_at > p_at) then
    raise exception 'that is before its link began' using errcode = '22023';
  end if;
  update public.monitor_machine_links set to_at = date_trunc('hour', p_at, 'UTC') + interval '1 hour' where machine_id = p_machine and to_at is null;
  update public.monitor_machine_places set to_at = greatest(p_at, from_at) where machine_id = p_machine and to_at is null;
  update public.monitor_machines set state = 'retired' where id = p_machine;
end $$;
revoke all on function public.monitor_register_retire(text, timestamptz) from public, anon, authenticated;

-- For a member: adds machines, all or none. Each { name, kind, maker, model, serial, place, link: { source, name }, replaces, since }.
-- replaces retires that machine: the new one has its own ID and history. Returns the new IDs.
create or replace function public.monitor_add_machines(p_site uuid, p_machines jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x jsonb; v_id text; v_old text; v_out jsonb := '[]'; v_who text := public.monitor_member_name();
begin
  perform public.monitor_register_gate(p_site);
  if jsonb_typeof(p_machines) is distinct from 'array' or jsonb_array_length(p_machines) = 0 then raise exception 'say which machines' using errcode = '22023'; end if;
  if jsonb_array_length(p_machines) > 200 or (select count(*) from public.monitor_machines m where m.site_id = p_site) + jsonb_array_length(p_machines) > 2000 then
    raise exception 'that is more machines than one site can register' using errcode = '54000';
  end if;
  for x in select v from jsonb_array_elements(p_machines) with ordinality j(v, i) order by i loop
    if btrim(coalesce(x ->> 'name', '')) = '' then raise exception 'give the machine a name' using errcode = '22023'; end if;
    v_id := public.monitor_new_machine_id(); v_old := nullif(x ->> 'replaces', '');
    if v_old is not null then
      if not exists (select 1 from public.monitor_machines m where m.site_id = p_site and m.id = v_old) then raise exception 'no such machine' using errcode = '22023'; end if;
      perform public.monitor_register_retire(v_old, public.monitor_register_when(x -> 'since'));
      update public.monitor_machines set rev = rev + 1, who = v_who, at = now() where id = v_old;
      insert into public.monitor_machine_log (site_id, machine_id, rev, change, who, user_id)
      select p_site, v_old, m.rev, jsonb_build_object('do', 'retire', 'at', x -> 'since', 'replacedBy', v_id), v_who, auth.uid() from public.monitor_machines m where m.id = v_old;
    end if;
    insert into public.monitor_machines (id, site_id, name, kind, maker, model, serial, alias, replaces, who)
    values (v_id, p_site, btrim(x ->> 'name'), btrim(coalesce(x ->> 'kind', '')), btrim(coalesce(x ->> 'maker', '')), btrim(coalesce(x ->> 'model', '')), btrim(coalesce(x ->> 'serial', '')), v_id, v_old, v_who);
    if btrim(coalesce(x ->> 'place', '')) <> '' then
      insert into public.monitor_machine_places (site_id, machine_id, place, who) values (p_site, v_id, btrim(x ->> 'place'), v_who);
    end if;
    if jsonb_typeof(x -> 'link') = 'object' then perform public.monitor_register_link(p_site, v_id, x -> 'link'); end if;
    insert into public.monitor_machine_log (site_id, machine_id, rev, change, who, user_id) values (p_site, v_id, 1, x || '{"do":"add"}', v_who, auth.uid());
    v_out := v_out || to_jsonb(v_id);
  end loop;
  return v_out;
end $$;
revoke all on function public.monitor_add_machines(uuid, jsonb) from public, anon;
grant execute on function public.monitor_add_machines(uuid, jsonb) to authenticated;

-- For a member: one change to one machine, { do: edit | link | unlink | move | retire, ... }. p_rev is the version it was
-- made from: if someone has changed the machine since, this is refused with their name and nothing is lost.
create or replace function public.monitor_change_machine(p_site uuid, p_id text, p_rev int, p_change jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  m public.monitor_machines; l public.monitor_machine_links; h public.monitor_machine_places; v_at timestamptz; v_place text;
  v_do text := p_change ->> 'do'; v_who text := public.monitor_member_name(); v_wrong boolean := coalesce(p_change ->> 'wrong', '') = 'true';
begin
  perform public.monitor_register_gate(p_site);
  select * into m from public.monitor_machines x where x.site_id = p_site and x.id = p_id for update;
  if not found then raise exception 'no such machine' using errcode = '22023'; end if;
  if m.rev is distinct from p_rev then raise exception 'changed by %', m.who using errcode = '40001'; end if;
  if v_do = 'edit' then
    if p_change ? 'name' and btrim(coalesce(p_change ->> 'name', '')) = '' then raise exception 'give the machine a name' using errcode = '22023'; end if;
    if p_change ? 'state' and p_change ->> 'state' is distinct from m.state then
      if coalesce(p_change ->> 'state', '') not in ('draft', 'commissioned', 'active', 'retired') then raise exception 'no such state: %', p_change ->> 'state' using errcode = '22023'; end if;
      if p_change ->> 'state' = 'retired' then raise exception 'Retire the machine instead' using errcode = '22023'; end if;
    end if;
    update public.monitor_machines set name = btrim(coalesce(p_change ->> 'name', name)), kind = btrim(coalesce(p_change ->> 'kind', kind)), maker = btrim(coalesce(p_change ->> 'maker', maker)),
      model = btrim(coalesce(p_change ->> 'model', model)), serial = btrim(coalesce(p_change ->> 'serial', serial)), state = coalesce(p_change ->> 'state', state) where id = m.id;
  elsif v_do = 'link' then perform public.monitor_register_link(p_site, m.id, p_change);
  elsif v_do = 'unlink' then
    -- One that has ended can still be taken back as wrong.
    select * into l from public.monitor_machine_links x where x.machine_id = m.id and x.source = p_change ->> 'source' and x.name = p_change ->> 'name' and not x.wrong and (x.to_at is null or v_wrong) order by x.id desc limit 1;
    if not found then raise exception 'no such link' using errcode = '22023'; end if;
    if v_wrong then
      update public.monitor_machine_links set wrong = true, to_at = coalesce(to_at, greatest(now(), from_at)) where id = l.id;
      if l.source = 'controller' and m.alias = l.name then update public.monitor_machines set alias = id where id = m.id; end if;
    else
      v_at := public.monitor_register_when(p_change -> 'at');
      if v_at < l.from_at then raise exception 'that is before its link began' using errcode = '22023'; end if;
      update public.monitor_machine_links set to_at = date_trunc('hour', v_at, 'UTC') + interval '1 hour' where id = l.id;
    end if;
  elsif v_do = 'move' then
    v_place := btrim(coalesce(p_change ->> 'place', '')); v_at := public.monitor_register_when(p_change -> 'at');
    if v_place = '' then raise exception 'say where it went' using errcode = '22023'; end if;
    if m.state = 'retired' then raise exception 'this machine is retired' using errcode = '22023'; end if;
    select * into h from public.monitor_machine_places x where x.machine_id = m.id and x.to_at is null;
    if h.place = v_place then raise exception 'it is already there' using errcode = '22023'; end if;
    -- Times are given to the second, and where it is now was kept to finer than that.
    if v_at < date_trunc('second', h.from_at) then raise exception 'that is before it came to where it is now' using errcode = '22023'; end if;
    update public.monitor_machine_places set to_at = greatest(v_at, from_at) where id = h.id;
    insert into public.monitor_machine_places (site_id, machine_id, place, from_at, who) values (p_site, m.id, v_place, v_at, v_who);
  elsif v_do = 'retire' then perform public.monitor_register_retire(m.id, public.monitor_register_when(p_change -> 'at'));
  else raise exception 'no such change: %', v_do using errcode = '22023';
  end if;
  update public.monitor_machines set rev = rev + 1, who = v_who, at = now() where id = m.id;
  insert into public.monitor_machine_log (site_id, machine_id, rev, change, who, user_id) values (p_site, m.id, m.rev + 1, p_change, v_who, auth.uid());
  return m.rev + 1;
end $$;
revoke all on function public.monitor_change_machine(uuid, text, int, jsonb) from public, anon;
grant execute on function public.monitor_change_machine(uuid, text, int, jsonb) to authenticated;

-- For a member: the site's register, in the shape monitor/register.mjs works on. Times in seconds.
create or replace function public.monitor_list_machines(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'kind', m.kind, 'maker', m.maker, 'model', m.model, 'serial', m.serial, 'alias', m.alias,
      'state', m.state, 'replaces', m.replaces, 'rev', m.rev, 'by', m.who, 'at', extract(epoch from m.at)::bigint,
      'links', coalesce((select jsonb_agg(jsonb_build_object('source', l.source, 'name', l.name, 'from', extract(epoch from l.from_at)::bigint, 'to', extract(epoch from l.to_at)::bigint,
        'wrong', l.wrong, 'by', l.who, 'at', extract(epoch from l.at)::bigint) order by l.id) from public.monitor_machine_links l where l.machine_id = m.id), '[]'),
      'places', coalesce((select jsonb_agg(jsonb_build_object('place', p.place, 'from', extract(epoch from p.from_at)::bigint, 'to', extract(epoch from p.to_at)::bigint, 'by', p.who) order by p.id)
        from public.monitor_machine_places p where p.machine_id = m.id), '[]')) order by m.n)
    from public.monitor_machines m where m.site_id = p_site), '[]');
end $$;
revoke all on function public.monitor_list_machines(uuid) from public, anon;
grant execute on function public.monitor_list_machines(uuid) to authenticated;
