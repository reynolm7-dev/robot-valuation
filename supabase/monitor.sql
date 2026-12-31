-- Robot monitoring uploads (STA-58). Run after schema.sql, in the Supabase SQL editor. Safe to re-run.
--
-- How it works:
--   * Each monitored site gets a random token. Only its SHA-256 is stored here; the token itself goes into the
--     agent's config on the factory PC. Make one with:  select public.monitor_new_site('Short site name');
--     (run it in the SQL editor; it returns the token once).
--   * The agent posts hourly summaries and stop windows to the monitor_ingest function with the site token and
--     the project's public anon key. It can't read anything back, and can only add files for its own site.
--   * Staff read uploads in the dashboard, or with monitor/pull.mjs and the service_role key (never commit it).
--   * Stop a site at once with:  update public.monitor_sites set active = false where name = '...';

create table if not exists public.monitor_sites (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique check (char_length(name) between 1 and 80),
  token_sha256 text not null unique check (token_sha256 ~ '^[0-9a-f]{64}$'),
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists public.monitor_uploads (
  id          bigint generated always as identity primary key,
  site_id     uuid not null references public.monitor_sites (id) on delete cascade,
  kind        text not null check (kind in ('summary', 'event', 'status', 'readings')),
  name        text not null check (name ~ '^[A-Za-z0-9._-]{1,120}$'),
  body        jsonb not null,
  bytes       integer not null,
  received_at timestamptz not null default now(),
  unique (site_id, name)   -- the agent retries; a repeat of the same file is ignored
);
create index if not exists monitor_uploads_site_time on public.monitor_uploads (site_id, received_at);
-- Readings (batches from the gateway's OPC UA and MQTT connectors) were added later; widen the check on old tables too.
alter table public.monitor_uploads drop constraint if exists monitor_uploads_kind_check;
alter table public.monitor_uploads add constraint monitor_uploads_kind_check check (kind in ('summary', 'event', 'status', 'readings'));
create index if not exists monitor_uploads_site_kind_time on public.monitor_uploads (site_id, kind, received_at);

alter table public.monitor_sites enable row level security;
alter table public.monitor_uploads enable row level security;
revoke all on public.monitor_sites, public.monitor_uploads from anon, authenticated;
grant select on public.monitor_sites, public.monitor_uploads to authenticated;

drop policy if exists "monitor_sites: staff read" on public.monitor_sites;
create policy "monitor_sites: staff read" on public.monitor_sites for select to authenticated using (public.is_staff());
drop policy if exists "monitor_uploads: staff read" on public.monitor_uploads;
create policy "monitor_uploads: staff read" on public.monitor_uploads for select to authenticated using (public.is_staff());

-- What was refused, and why, so the factory sees it on the Readers page instead of a gap nobody can explain. The file is
-- kept too, up to 10 MB a site, for whoever mends the reader (no body: it was too big or past that). The newest 500 a site,
-- for 90 days. Sending the same file again once it can be used stores it and takes it off this list.
create table if not exists public.monitor_refused (
  id          bigint generated always as identity primary key,
  site_id     uuid not null references public.monitor_sites (id) on delete cascade,
  kind        text not null check (char_length(kind) <= 40),
  name        text not null check (char_length(name) <= 120),
  why         text not null check (why in ('name', 'kind', 'size', 'shape', 'version', 'period', 'figures', 'stop', 'readings', 'budget')),
  times       integer not null default 1,   -- 'budget' is one row a day, with how many batches were skipped
  bytes       bigint not null,
  body        jsonb,
  received_at timestamptz not null default now(),
  unique (site_id, name)
);
create index if not exists monitor_refused_site_time on public.monitor_refused (site_id, received_at);
alter table public.monitor_refused enable row level security;
revoke all on public.monitor_refused from anon, authenticated;
grant select (id, site_id, kind, name, why, times, bytes, received_at) on public.monitor_refused to authenticated;
drop policy if exists "monitor_refused: staff read" on public.monitor_refused;
create policy "monitor_refused: staff read" on public.monitor_refused for select to authenticated using (public.is_staff());

-- Why a file can't be used, or null. It asks only for what the app needs to read the file at all: a reader may leave out
-- what it doesn't know, such as the robot's serial number. monitor/README.md lists what each kind holds.
create or replace function public.monitor_upload_problem(p_kind text, p_name text, p_body jsonb, p_bytes int)
returns text language plpgsql stable set search_path = '' as $$
begin
  if coalesce(p_name, '') !~ '^[A-Za-z0-9._-]{1,120}$' then return 'name'; end if;
  if p_kind is null or p_kind not in ('summary', 'event', 'status', 'readings') then return 'kind'; end if;
  if p_bytes > 600000 then return 'size'; end if;
  if jsonb_typeof(p_body) is distinct from 'object' then return 'shape'; end if;
  if p_body -> 'v' is distinct from '1'::jsonb then return 'version'; end if;
  if p_kind = 'summary' then
    begin
      if (p_body ->> 'periodFrom') !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d' or (p_body ->> 'periodTo') !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d'
        or ((p_body ->> 'periodFrom')::timestamptz <= (p_body ->> 'periodTo')::timestamptz) is not true then return 'period'; end if;
    exception when data_exception then return 'period';   -- no such day, time or time zone
    end;
    if coalesce(jsonb_typeof(p_body -> 'summary'), 'null') not in ('object', 'null')
      or coalesce(jsonb_typeof(p_body -> 'findings'), 'null') not in ('array', 'null') then return 'figures'; end if;
  elsif p_kind = 'event' then
    if jsonb_typeof(p_body -> 'at') is distinct from 'number' or jsonb_typeof(p_body -> 'kind') is distinct from 'string' then return 'stop'; end if;
  elsif p_kind = 'readings' then
    if jsonb_typeof(p_body #> '{connector,id}') is distinct from 'string' or jsonb_typeof(p_body -> 'readings') is distinct from 'array' then return 'readings'; end if;
    if exists (select 1 from jsonb_array_elements(p_body -> 'readings') r where jsonb_typeof(r -> 'assetId') is distinct from 'string'
      or jsonb_typeof(r -> 'signal') is distinct from 'string' or jsonb_typeof(r -> 't') is distinct from 'number') then return 'readings'; end if;
  end if;
  return null;
end $$;
revoke all on function public.monitor_upload_problem(text, text, jsonb, int) from public, anon, authenticated;

-- The only way in for the agent. Returns 'stored', 'duplicate', 'refused' (it can't be used: see monitor_refused) or
-- 'skipped' (readings over their daily budget). It raises only for a bad token or a full day, which waiting can mend: a
-- reader keeps sending a file that raised, and everything behind it waits.
create or replace function public.monitor_ingest(p_token text, p_kind text, p_name text, p_body jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_site uuid;
  v_bytes integer := coalesce(octet_length(p_body::text), 0);
  v_why text;
  v_id bigint;
begin
  select s.id into v_site from public.monitor_sites s
   where s.active and s.token_sha256 = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if v_site is null then raise exception 'unknown or inactive site token' using errcode = '28000'; end if;
  v_why := public.monitor_upload_problem(p_kind, p_name, p_body, v_bytes);
  if v_why is not null then
    insert into public.monitor_refused (site_id, kind, name, why, bytes, body)
    values (v_site, left(coalesce(p_kind, ''), 40), left(coalesce(p_name, ''), 120), v_why, v_bytes,
      case when v_why <> 'size' and v_bytes <= 600000 and (select coalesce(sum(f.bytes), 0) from public.monitor_refused f
        where f.site_id = v_site and f.body is not null) + v_bytes <= 10000000 then p_body end)
    on conflict (site_id, name) do nothing;
    delete from public.monitor_refused f where f.site_id = v_site and (f.received_at < now() - interval '90 days'
      or f.id not in (select k.id from public.monitor_refused k where k.site_id = v_site order by k.received_at desc, k.id desc limit 500));
    return 'refused';
  end if;
  if p_kind = 'readings' then
    -- Readings are the bulky kind, so they have their own budget: 10 MB a site a day, kept for 7 days. Past the
    -- budget a batch is skipped, not refused, so the gateway carries on and summaries and stops are never held up.
    if (select coalesce(sum(u.bytes), 0) from public.monitor_uploads u
         where u.site_id = v_site and u.kind = 'readings' and u.received_at > now() - interval '1 day') + v_bytes > 10000000 then
      insert into public.monitor_refused as f (site_id, kind, name, why, bytes)
      values (v_site, 'readings', 'over-the-daily-limit-' || to_char(now() at time zone 'UTC', 'YYYY-MM-DD'), 'budget', v_bytes)
      on conflict (site_id, name) do update set times = f.times + 1, bytes = f.bytes + excluded.bytes, received_at = now();
      return 'skipped';
    end if;
    delete from public.monitor_uploads u
     where u.site_id = v_site and u.kind = 'readings' and u.received_at < now() - interval '7 days';
  -- About 25 uploads an hour is normal (one summary plus stops). This stops a broken agent filling the database.
  elsif (select count(*) from public.monitor_uploads u
          where u.site_id = v_site and u.kind <> 'readings' and u.received_at > now() - interval '1 day') >= 2000 then
    raise exception 'daily upload limit reached for this site' using errcode = '54000';
  end if;
  insert into public.monitor_uploads (site_id, kind, name, body, bytes)
  values (v_site, p_kind, p_name, p_body, v_bytes)
  on conflict (site_id, name) do nothing
  returning id into v_id;
  delete from public.monitor_refused f where f.site_id = v_site and f.name = p_name;
  return case when v_id is null then 'duplicate' else 'stored' end;
end $$;
revoke all on function public.monitor_ingest(text, text, text, jsonb) from public;
grant execute on function public.monitor_ingest(text, text, text, jsonb) to anon, authenticated;

-- For you, in the SQL editor only. Returns the new site's token once; store it in the agent's config, not here.
create or replace function public.monitor_new_site(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into public.monitor_sites (name, token_sha256)
  values (p_name, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'));
  return v_token;
end $$;
revoke all on function public.monitor_new_site(text) from public, anon, authenticated;
