-- The activity log: who changed what on a site (jobs, sign-offs, settings, customer links), shown on Home and in
-- Settings. Run after sites.sql. Safe to re-run.
--
-- It has its own table, written only by the server: who and when come from the signed-in user, not from the browser,
-- and no one but Halberd staff can change or remove an entry. Members read it through monitor_site_activity; API
-- keys can't read it. Who is the part of the member's email before the @. The last 1,000 changes a site are kept.
--
-- It also holds comments: what people write on a robot's, a job's or the site's timeline. A comment names its record
-- in subject ('robot:<serial>', 'job:<id>' or 'site'), is kept until its author deletes it (up to 2000 a site), and only
-- its author can delete it. Changes can name a record too, so they show on that record's timeline.

create table if not exists public.monitor_activity (
  id      bigint generated always as identity primary key,
  site_id uuid not null references public.monitor_sites (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  who     text not null,
  what    text not null,
  at      timestamptz not null default now()
);
alter table public.monitor_activity add column if not exists kind text not null default 'change';
alter table public.monitor_activity add column if not exists subject text;
alter table public.monitor_activity drop constraint if exists monitor_activity_what_check;
alter table public.monitor_activity drop constraint if exists monitor_activity_what_len;
alter table public.monitor_activity add constraint monitor_activity_what_len check (char_length(what) between 1 and 500);
alter table public.monitor_activity drop constraint if exists monitor_activity_kind_ok;
alter table public.monitor_activity add constraint monitor_activity_kind_ok check (kind in ('change', 'comment'));
alter table public.monitor_activity drop constraint if exists monitor_activity_subject_ok;
alter table public.monitor_activity add constraint monitor_activity_subject_ok
  check (subject is null or subject ~ '^(site|robot:[A-Za-z0-9._-]{1,60}|job:[A-Za-z0-9._-]{1,60})$');
create index if not exists monitor_activity_site on public.monitor_activity (site_id, id desc);
create index if not exists monitor_activity_subject on public.monitor_activity (site_id, subject, id desc) where subject is not null;
alter table public.monitor_activity enable row level security;
revoke all on public.monitor_activity from anon, authenticated;

-- Who a member is in the log: the part of their email before the @.
create or replace function public.monitor_member_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(left((select split_part(u.email, '@', 1) from auth.users u where u.id = auth.uid()), 40), ''), 'Someone')
$$;
revoke all on function public.monitor_member_name() from public, anon, authenticated;

-- Checks a member may write to the log now: signed in, on the site, at most 300 entries a minute a site: a stock count writes one for each item, and a line turned away is lost.
create or replace function public.monitor_activity_gate(p_site uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  if (select count(*) from public.monitor_activity where site_id = p_site and at > now() - interval '1 minute') >= 300 then
    raise exception 'too many changes at once: try again shortly' using errcode = '54000';
  end if;
end $$;
revoke all on function public.monitor_activity_gate(uuid) from public, anon, authenticated;

-- For a member: notes one change, optionally on one record. The last 1,000 changes a site are kept: more than one minute's, or the limit above would never be met, and one long stock count would push out the rest.
drop function if exists public.monitor_log_activity(uuid, text);
create or replace function public.monitor_log_activity(p_site uuid, p_what text, p_subject text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_what text := left(btrim(coalesce(p_what, '')), 120); v_cut bigint;
begin
  perform public.monitor_activity_gate(p_site);
  if v_what = '' then raise exception 'say what changed' using errcode = '22023'; end if;
  if p_subject is not null and p_subject !~ '^(site|robot:[A-Za-z0-9._-]{1,60}|job:[A-Za-z0-9._-]{1,60})$' then
    raise exception 'no such record' using errcode = '22023';
  end if;
  insert into public.monitor_activity (site_id, user_id, who, what, subject) values (p_site, auth.uid(), public.monitor_member_name(), v_what, p_subject);
  select id into v_cut from public.monitor_activity where site_id = p_site and kind = 'change' order by id desc offset 1000 limit 1;
  if v_cut is not null then delete from public.monitor_activity where site_id = p_site and kind = 'change' and id <= v_cut; end if;
end $$;
revoke all on function public.monitor_log_activity(uuid, text, text) from public, anon;
grant execute on function public.monitor_log_activity(uuid, text, text) to authenticated;

-- For a member: a comment on a robot, a job or the site. Returns its id.
create or replace function public.monitor_add_comment(p_site uuid, p_subject text, p_text text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_text text := btrim(coalesce(p_text, '')); v_id bigint;
begin
  perform public.monitor_activity_gate(p_site);
  if coalesce(p_subject, '') !~ '^(site|robot:[A-Za-z0-9._-]{1,60}|job:[A-Za-z0-9._-]{1,60})$' then
    raise exception 'no such record' using errcode = '22023';
  end if;
  if v_text = '' then raise exception 'write a comment first' using errcode = '22023'; end if;
  if char_length(v_text) > 500 then raise exception 'a comment can be up to 500 characters' using errcode = '22001'; end if;
  if (select count(*) from public.monitor_activity where site_id = p_site and kind = 'comment') >= 2000 then
    raise exception 'this site has the most comments it can keep: delete some old ones' using errcode = '54000';
  end if;
  insert into public.monitor_activity (site_id, user_id, who, what, kind, subject)
  values (p_site, auth.uid(), public.monitor_member_name(), v_text, 'comment', p_subject) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.monitor_add_comment(uuid, text, text) from public, anon;
grant execute on function public.monitor_add_comment(uuid, text, text) to authenticated;

-- For a member: deletes a comment they wrote. Changes can't be deleted. Returns whether one was deleted.
create or replace function public.monitor_delete_comment(p_site uuid, p_id bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  delete from public.monitor_activity where site_id = p_site and id = p_id and kind = 'comment' and user_id = auth.uid();
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.monitor_delete_comment(uuid, bigint) from public, anon;
grant execute on function public.monitor_delete_comment(uuid, bigint) to authenticated;

-- For a member: the newest entries first, all of them or one record's. mine: the member wrote it.
drop function if exists public.monitor_site_activity(uuid, int);
create or replace function public.monitor_site_activity(p_site uuid, p_limit int default 60, p_subject text default null)
returns table (id bigint, at bigint, who text, what text, kind text, subject text, mine boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  return query select a.id, extract(epoch from a.at)::bigint, a.who, a.what, a.kind, a.subject, a.user_id is not distinct from auth.uid() and a.user_id is not null
    from public.monitor_activity a
    where a.site_id = p_site and (p_subject is null or a.subject = p_subject)
    order by a.id desc limit least(greatest(coalesce(p_limit, 60), 1), 500);
end $$;
revoke all on function public.monitor_site_activity(uuid, int, text) from public, anon;
grant execute on function public.monitor_site_activity(uuid, int, text) to authenticated;

-- The log used to be kept in the settings, where anyone who could save them could rewrite it. It is dropped from there.
update public.monitor_sites set settings = settings - 'activity' where settings ? 'activity';
