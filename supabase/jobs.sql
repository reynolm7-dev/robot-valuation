-- A customer's link to one job: how many parts are made, when it should be done and whether it is on time, counted
-- live from the robot's hourly summaries. Like a report link (online.sql): the token is shown once, only its hash is
-- kept, and it expires. Whoever has the link sees that one job and the factory's name, never robot data.
-- Runs after sites.sql (jobs are in monitor_sites.settings.jobs). Safe to re-run.

create table if not exists public.monitor_job_shares (
  id           bigint generated always as identity primary key,
  token_sha256 text not null unique check (token_sha256 ~ '^[0-9a-f]{64}$'),
  site_id      uuid not null references public.monitor_sites (id) on delete cascade,
  job_id       text not null check (job_id ~ '^[A-Za-z0-9_-]{1,40}$'),
  created_by   uuid references auth.users (id) on delete set null,
  expires_at   timestamptz not null,
  created_at   timestamptz not null default now()
);
create index if not exists monitor_job_shares_site on public.monitor_job_shares (site_id, job_id);
-- The last answer for the link and when it was worked out. An open link answers from here for a minute, so however
-- often it is loaded, the robot data is counted at most once a minute per link.
alter table public.monitor_job_shares add column if not exists cached jsonb;
alter table public.monitor_job_shares add column if not exists cached_at timestamptz;
alter table public.monitor_job_shares enable row level security;
revoke all on public.monitor_job_shares from anon, authenticated;

-- A job's start or due as a time: "2026-12-14" (end of that day, UTC) or "2026-12-14T06:00" (UTC unless it says).
create or replace function public.monitor_job_time(p text, p_end_of_day boolean default false) returns timestamptz
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p = '' then return null; end if;
  if p ~ '^\d{4}-\d{2}-\d{2}$' then return (p || case when p_end_of_day then 'T23:59:59Z' else 'T00:00:00Z' end)::timestamptz; end if;
  if p ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$' then
    return (case when p ~ '(Z|[+-]\d{2}:?\d{2})$' then p else p || 'Z' end)::timestamptz;
  end if;
  return null;
exception when others then return null;
end $$;

-- A member makes a link to one of the site's jobs. Returns the token once; the link is
-- <site>/app/shared.html#j=<token>. At most 20 live job links a site.
create or replace function public.monitor_share_job(p_site uuid, p_job text, p_days int default 30) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); v_n int;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  if p_days not between 1 and 90 then raise exception 'a link lasts 1 to 90 days' using errcode = '22023'; end if;
  if not exists (select 1 from public.monitor_sites s, jsonb_array_elements(coalesce(s.settings -> 'jobs', '[]')) j
                  where s.id = p_site and j ->> 'id' = p_job) then
    raise exception 'no such job' using errcode = '22023';
  end if;
  select count(*) into v_n from public.monitor_job_shares where site_id = p_site and expires_at > now();
  if v_n >= 20 then raise exception 'a site can have 20 job links at once; end some first' using errcode = '54000'; end if;
  insert into public.monitor_job_shares (token_sha256, site_id, job_id, created_by, expires_at)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), p_site, p_job, auth.uid(), now() + make_interval(days => p_days));
  return v_token;
end $$;
revoke all on function public.monitor_share_job(uuid, text, int) from public, anon;
grant execute on function public.monitor_share_job(uuid, text, int) to authenticated;

-- Ends every link to a job at once.
create or replace function public.monitor_unshare_job(p_site uuid, p_job text) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  delete from public.monitor_job_shares where site_id = p_site and job_id = p_job;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.monitor_unshare_job(uuid, text) from public, anon;
grant execute on function public.monitor_unshare_job(uuid, text) to authenticated;

-- What a robot is called in its uploads. Pages, jobs and rules name a robot by its first controller's serial number. Once a
-- site has a register of machines (register.sql, run later), that robot may have had other controllers since: these give
-- every serial number it had and for how long, and the robot a serial number meant at a time. Without one, a name is itself.
create or replace function public.monitor_names_of(p_site uuid, p_serial text)
returns table (name text, from_at timestamptz, to_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if to_regclass('public.monitor_machine_links') is not null then
    return query select l.name, coalesce(l.from_at, '-infinity'), coalesce(l.to_at, 'infinity')
      from public.monitor_machines m join public.monitor_machine_links l on l.machine_id = m.id
     where m.site_id = p_site and m.alias = p_serial and l.source = 'controller' and not l.wrong;
    -- A site that has started its register shows nothing under a name nobody linked.
    if found or exists (select 1 from public.monitor_machines m where m.site_id = p_site) then return; end if;
  end if;
  return query select p_serial, '-infinity'::timestamptz, 'infinity'::timestamptz;
end $$;
revoke all on function public.monitor_names_of(uuid, text) from public, anon, authenticated;
create or replace function public.monitor_robot_at(p_site uuid, p_name text, p_at timestamptz) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  if to_regclass('public.monitor_machine_links') is null then return p_name; end if;
  select m.alias into v from public.monitor_machine_links l join public.monitor_machines m on m.id = l.machine_id
   where l.site_id = p_site and l.source = 'controller' and not l.wrong and l.name = coalesce(p_name, '')
     and p_at >= coalesce(l.from_at, '-infinity') and p_at < coalesce(l.to_at, 'infinity');
  return coalesce(v, p_name);
end $$;
revoke all on function public.monitor_robot_at(uuid, text, timestamptz) from public, anon, authenticated;

-- For whoever has the link, signed in or not. Mirrors jobProgress in monitor/business.mjs: parts are counted cycles
-- times parts a cycle since the start, at the job's robot (else the last robot on the line); the rate is the last
-- 3 days the job has run. Null when the link is unknown, expired, ended, or the job was removed. An answer up to a
-- minute old is given again rather than counted afresh.
create or replace function public.monitor_shared_job(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_share public.monitor_job_shares; v_site public.monitor_sites; v_job jsonb; v_serial text; v_ppc numeric;
  v_start timestamptz; v_due timestamptz; v_qty bigint; v_made bigint; v_recent bigint; v_span numeric;
  v_rate numeric; v_eta timestamptz; v_status text; v_last timestamptz; v_out jsonb;
begin
  select * into v_share from public.monitor_job_shares
   where token_sha256 = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and expires_at > now();
  if not found then return null; end if;
  if v_share.cached_at > now() - interval '1 minute' then
    -- Still checks the job is there, so removing it closes the link at once.
    return case when exists (select 1 from public.monitor_sites s, jsonb_array_elements(coalesce(s.settings -> 'jobs', '[]')) j
                              where s.id = v_share.site_id and j ->> 'id' = v_share.job_id) then v_share.cached end;
  end if;
  update public.monitor_job_shares set cached = null, cached_at = now() where id = v_share.id;
  select * into v_site from public.monitor_sites where id = v_share.site_id;
  select j into v_job from jsonb_array_elements(coalesce(v_site.settings -> 'jobs', '[]')) j where j ->> 'id' = v_share.job_id limit 1;
  if v_job is null then return null; end if;
  v_serial := coalesce(nullif(v_job ->> 'robot', ''), v_site.settings -> 'line' ->> (jsonb_array_length(coalesce(v_site.settings -> 'line', '[]')) - 1));
  v_ppc := greatest(1, coalesce(case when v_site.settings ->> 'partsPerCycle' ~ '^\d+(\.\d+)?$' then (v_site.settings ->> 'partsPerCycle')::numeric end, 1));
  v_start := public.monitor_job_time(v_job ->> 'start');
  v_due := public.monitor_job_time(v_job ->> 'due', true);
  v_qty := case when v_job ->> 'qty' ~ '^\d{1,9}$' then (v_job ->> 'qty')::bigint else 0 end;
  if v_start is null or v_qty = 0 then return null; end if;
  -- The data runs to the robot's latest hour, not to now, so a quiet network doesn't read as a stopped job.
  select max((u.body ->> 'periodTo')::timestamptz) into v_last from public.monitor_uploads u
   where u.site_id = v_site.id and u.kind = 'summary' and (v_serial is null or exists (select 1 from public.monitor_names_of(v_site.id, v_serial) n where n.name = coalesce(u.body -> 'robot' ->> 'serial', '')
         and (u.body ->> 'periodFrom')::timestamptz >= n.from_at and (u.body ->> 'periodFrom')::timestamptz < n.to_at))
     and u.received_at > now() - interval '42 days';
  v_last := least(coalesce(v_last, now()), now());
  if v_start > v_last then v_made := 0; v_rate := null;
  else
    select count(*) filter (where (c ->> 0)::numeric >= extract(epoch from v_start)),
           count(*) filter (where (c ->> 0)::numeric >= extract(epoch from greatest(v_start, v_last - interval '3 days')))
      into v_made, v_recent
      from public.monitor_uploads u, jsonb_array_elements(coalesce(u.body -> 'summary' -> 'cycles', '[]')) c
     where u.site_id = v_site.id and u.kind = 'summary' and (v_serial is null or exists (select 1 from public.monitor_names_of(v_site.id, v_serial) n where n.name = coalesce(u.body -> 'robot' ->> 'serial', '')
         and (u.body ->> 'periodFrom')::timestamptz >= n.from_at and (u.body ->> 'periodFrom')::timestamptz < n.to_at))
       and (u.body ->> 'periodFrom')::timestamptz >= v_start - interval '1 hour' and (u.body ->> 'periodFrom')::timestamptz < v_last;
    v_made := least(v_qty, floor(v_made * v_ppc));
    v_span := extract(epoch from (v_last - greatest(v_start, v_last - interval '3 days')));
    v_rate := case when v_span > 3600 then v_recent * v_ppc / v_span * 86400 end;
  end if;
  if v_made >= v_qty then v_status := 'done';
  elsif v_start > v_last then v_status := 'waiting';
  else
    v_eta := case when v_rate > 0 then v_last + make_interval(secs => (v_qty - v_made) / v_rate * 86400) end;
    v_status := case when v_due is null then 'ontime' when v_eta is null then case when v_last > v_due then 'behind' else 'waiting' end
                     when v_eta > v_due then 'behind' else 'ontime' end;
  end if;
  v_out := jsonb_build_object('factory', v_site.name, 'name', v_job ->> 'name', 'customer', v_job ->> 'customer',
    'qty', v_qty, 'made', v_made, 'start', v_start, 'due', v_due, 'rate', round(v_rate), 'eta', v_eta, 'status', v_status,
    'updated', v_last, 'expires_at', v_share.expires_at);
  update public.monitor_job_shares set cached = v_out where id = v_share.id;
  return v_out;
end $$;
revoke all on function public.monitor_shared_job(text) from public;
grant execute on function public.monitor_shared_job(text) to anon, authenticated;
