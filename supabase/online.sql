-- The online view (F12) and sharing with an integrator (F16). Run after alerts.sql, in the Supabase SQL editor.
-- Safe to re-run.
--
-- * A factory user sees only the sites they're a member of: their robots' hourly summaries, stop recordings, alerts
--   and weekly reports. Halberd staff add members (a user signs up on the website first):
--     insert into public.monitor_site_members (site_id, user_id)
--     select s.id, u.id from public.monitor_sites s, auth.users u where s.name = 'cell-3' and u.email = 'name@factory.ie';
-- * Weekly reports are published by Halberd with monitor/publish.mjs (secret key, Halberd's side only).
-- * A member can share one report through a private link that expires (30 days unless they choose otherwise).
--   Only a hash of the link's token is stored. The link works without signing in, for that report only.

create table if not exists public.monitor_site_members (
  site_id  uuid not null references public.monitor_sites (id) on delete cascade,
  user_id  uuid not null references auth.users (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (site_id, user_id)
);

create table if not exists public.monitor_reports (
  id          bigint generated always as identity primary key,
  site_id     uuid not null references public.monitor_sites (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 160),
  week_ending date not null,
  html        text not null check (octet_length(html) <= 2000000),
  created_at  timestamptz not null default now(),
  unique (site_id, title, week_ending)
);

create table if not exists public.monitor_shares (
  id           bigint generated always as identity primary key,
  token_sha256 text not null unique check (token_sha256 ~ '^[0-9a-f]{64}$'),
  report_id    bigint not null references public.monitor_reports (id) on delete cascade,
  created_by   uuid references auth.users (id) on delete set null,
  expires_at   timestamptz not null,
  created_at   timestamptz not null default now()
);

-- Member or staff, for one site. security definer so policies can call it without recursing into RLS.
create or replace function public.is_site_member(p_site uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_staff() or exists (select 1 from public.monitor_site_members m where m.site_id = p_site and m.user_id = auth.uid());
$$;
revoke all on function public.is_site_member(uuid) from public;
grant execute on function public.is_site_member(uuid) to authenticated;

alter table public.monitor_site_members enable row level security;
alter table public.monitor_reports enable row level security;
alter table public.monitor_shares enable row level security;
revoke all on public.monitor_site_members, public.monitor_reports, public.monitor_shares from anon, authenticated;
grant select on public.monitor_site_members, public.monitor_reports to authenticated;
-- Halberd's own reporting key (monitor/pull.mjs and publish.mjs): reads uploads, saves reports. Which sites: sites.sql.
grant select on public.monitor_uploads to service_role;
grant select, insert, update on public.monitor_reports to service_role;

-- Sites: members see the name and status, never the upload token's hash.
revoke select on public.monitor_sites from authenticated;
grant select (id, name, active, created_at, contact_email) on public.monitor_sites to authenticated;

drop policy if exists "monitor_site_members: own or staff" on public.monitor_site_members;
create policy "monitor_site_members: own or staff" on public.monitor_site_members for select to authenticated
  using (user_id = auth.uid() or public.is_staff());
drop policy if exists "monitor_sites: members read" on public.monitor_sites;
create policy "monitor_sites: members read" on public.monitor_sites for select to authenticated using (public.is_site_member(id));
drop policy if exists "monitor_uploads: members read" on public.monitor_uploads;
create policy "monitor_uploads: members read" on public.monitor_uploads for select to authenticated using (public.is_site_member(site_id));
drop policy if exists "monitor_refused: members read" on public.monitor_refused;
create policy "monitor_refused: members read" on public.monitor_refused for select to authenticated using (public.is_site_member(site_id));
drop policy if exists "monitor_alerts: members read" on public.monitor_alerts;
create policy "monitor_alerts: members read" on public.monitor_alerts for select to authenticated using (public.is_site_member(site_id));
drop policy if exists "monitor_reports: members read" on public.monitor_reports;
create policy "monitor_reports: members read" on public.monitor_reports for select to authenticated using (public.is_site_member(site_id));

-- F16: a member makes a private link to one report. Returns the token once; the link is <site>/app/shared.html#t=<token>.
create or replace function public.monitor_share_report(p_report bigint, p_days int default 30) returns text
language plpgsql security definer set search_path = '' as $$
declare v_site uuid; v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select site_id into v_site from public.monitor_reports where id = p_report;
  if v_site is null or not public.is_site_member(v_site) then raise exception 'no such report' using errcode = '42501'; end if;
  if p_days not between 1 and 90 then raise exception 'a link lasts 1 to 90 days' using errcode = '22023'; end if;
  insert into public.monitor_shares (token_sha256, report_id, created_by, expires_at)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), p_report, auth.uid(), now() + make_interval(days => p_days));
  return v_token;
end $$;
revoke all on function public.monitor_share_report(bigint, int) from public, anon;
grant execute on function public.monitor_share_report(bigint, int) to authenticated;

-- Ends every link to a report at once.
create or replace function public.monitor_unshare_report(p_report bigint) returns int
language plpgsql security definer set search_path = '' as $$
declare v_site uuid; v_n int;
begin
  select site_id into v_site from public.monitor_reports where id = p_report;
  if v_site is null or not public.is_site_member(v_site) then raise exception 'no such report' using errcode = '42501'; end if;
  delete from public.monitor_shares where report_id = p_report;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.monitor_unshare_report(bigint) from public, anon;
grant execute on function public.monitor_unshare_report(bigint) to authenticated;

-- For whoever has the link, signed in or not: that one report, until the link expires.
create or replace function public.monitor_shared_report(p_token text)
returns table (title text, week_ending date, html text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.title, r.week_ending, r.html, s.expires_at
    from public.monitor_shares s join public.monitor_reports r on r.id = s.report_id
   where s.token_sha256 = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and s.expires_at > now();
$$;
revoke all on function public.monitor_shared_report(text) from public;
grant execute on function public.monitor_shared_report(text) to anon, authenticated;
