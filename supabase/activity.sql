-- The activity log: who changed what on a site (jobs, sign-offs, settings, customer links), shown on Home and in
-- Settings. Run after sites.sql. Safe to re-run.
--
-- It has its own table, written only by the server: who and when come from the signed-in user, not from the browser,
-- and no one but Halberd staff can change or remove an entry. Members read it through monitor_site_activity; API
-- keys can't read it. Who is the part of the member's email before the @. The last 200 entries a site are kept.

create table if not exists public.monitor_activity (
  id      bigint generated always as identity primary key,
  site_id uuid not null references public.monitor_sites (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  who     text not null,
  what    text not null check (char_length(what) between 1 and 120),
  at      timestamptz not null default now()
);
create index if not exists monitor_activity_site on public.monitor_activity (site_id, id desc);
alter table public.monitor_activity enable row level security;
revoke all on public.monitor_activity from anon, authenticated;

-- For a member: notes one change. At most 30 a minute a site.
create or replace function public.monitor_log_activity(p_site uuid, p_what text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_what text := left(btrim(coalesce(p_what, '')), 120); v_cut bigint;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  if v_what = '' then raise exception 'say what changed' using errcode = '22023'; end if;
  if (select count(*) from public.monitor_activity where site_id = p_site and at > now() - interval '1 minute') >= 30 then
    raise exception 'too many changes at once: try again shortly' using errcode = '54000';
  end if;
  insert into public.monitor_activity (site_id, user_id, who, what)
  values (p_site, auth.uid(), coalesce(nullif(left((select split_part(u.email, '@', 1) from auth.users u where u.id = auth.uid()), 40), ''), 'Someone'), v_what);
  select id into v_cut from public.monitor_activity where site_id = p_site order by id desc offset 200 limit 1;
  if v_cut is not null then delete from public.monitor_activity where site_id = p_site and id <= v_cut; end if;
end $$;
revoke all on function public.monitor_log_activity(uuid, text) from public, anon;
grant execute on function public.monitor_log_activity(uuid, text) to authenticated;

-- For a member: the newest entries first.
create or replace function public.monitor_site_activity(p_site uuid, p_limit int default 60)
returns table (at bigint, who text, what text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  return query select extract(epoch from a.at)::bigint, a.who, a.what from public.monitor_activity a
    where a.site_id = p_site order by a.id desc limit least(greatest(coalesce(p_limit, 60), 1), 200);
end $$;
revoke all on function public.monitor_site_activity(uuid, int) from public, anon;
grant execute on function public.monitor_site_activity(uuid, int) to authenticated;

-- The log used to be kept in the settings, where anyone who could save them could rewrite it. It is dropped from there.
update public.monitor_sites set settings = settings - 'activity' where settings ? 'activity';
