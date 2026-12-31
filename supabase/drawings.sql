-- Drawings and their revisions: which one people work to. Run after records.sql and before plan.sql, quotes.sql and team.sql. Safe to re-run.
--
-- One revision of a drawing is approved at a time, and approving the next replaces it. Only a draft can be changed; what was approved
-- stays as it was. Halberd keeps where the file is, not the file. version counts every change to a drawing, so a yes is to what was on
-- the page. Members reach the tables only through the functions below; who and when come from the signed-in user.
-- monitor/drawing.mjs has the same rules for the demos: change both (supabase/tests/drawing-same.mjs puts the same requests to both).

create table if not exists public.monitor_drawings (
  site_id uuid not null references public.monitor_sites (id) on delete cascade,
  id      text not null check (id ~ '^[A-Za-z0-9._:-]{1,60}$'),
  number  text not null check (length(number) between 1 and 40),
  version int not null,
  at      timestamptz not null default clock_timestamp(),
  primary key (site_id, id)
);
create unique index if not exists monitor_drawings_number on public.monitor_drawings (site_id, lower(number));
create table if not exists public.monitor_drawing_revisions (
  site_id uuid not null,
  drawing text not null,
  n       int not null check (n > 0),
  body    jsonb not null check (octet_length(body::text) <= 8000),   -- { rev, name, part, note, link }
  state   text not null check (state in ('draft', 'review', 'approved', 'replaced', 'withdrawn')),
  who     text not null,
  user_id uuid references auth.users (id) on delete set null,
  at      timestamptz not null default clock_timestamp(),
  primary key (site_id, drawing, n),
  foreign key (site_id, drawing) references public.monitor_drawings (site_id, id) on delete cascade
);
create unique index if not exists monitor_drawing_revisions_rev on public.monitor_drawing_revisions (site_id, drawing, lower(body ->> 'rev'));
create unique index if not exists monitor_drawing_revisions_one on public.monitor_drawing_revisions (site_id, drawing) where state = 'approved';
create table if not exists public.monitor_drawing_events (
  e       bigint generated always as identity primary key,
  site_id uuid not null,
  drawing text not null,
  n       int not null,
  state   text not null,
  note    text,
  who     text not null,
  user_id uuid references auth.users (id) on delete set null,
  at      timestamptz not null default clock_timestamp(),
  foreign key (site_id, drawing) references public.monitor_drawings (site_id, id) on delete cascade
);
create index if not exists monitor_drawing_events_one on public.monitor_drawing_events (site_id, drawing, e);
alter table public.monitor_drawings enable row level security;             -- no policies: reached only through the functions below
alter table public.monitor_drawing_revisions enable row level security;
alter table public.monitor_drawing_events enable row level security;
revoke all on public.monitor_drawings, public.monitor_drawing_revisions, public.monitor_drawing_events from anon, authenticated;

-- A member of the site. Once roles are on (team.sql), p_roles may do it; null: any member may read.
create or replace function public.monitor_drawing_gate(p_site uuid, p_roles text[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  if p_roles is not null and to_regprocedure('public.monitor_team_allow(uuid, text[])') is not null then
    execute 'select public.monitor_team_allow($1, $2)' using p_site, p_roles; end if;
end $$;
revoke all on function public.monitor_drawing_gate(uuid, text[]) from public, anon, authenticated;

create or replace function public.monitor_drawing_last(p_site uuid, p_id text) returns text
language sql stable security definer set search_path = '' as $$
  select x.who from public.monitor_drawing_events x where x.site_id = p_site and x.drawing = p_id order by x.e desc limit 1
$$;
revoke all on function public.monitor_drawing_last(uuid, text) from public, anon, authenticated;

create or replace function public.monitor_drawing_word(p text) returns text
language sql immutable set search_path = '' as $$ select case p when 'review' then 'in review' when 'draft' then 'a draft' else p end $$;
revoke all on function public.monitor_drawing_word(text) from public, anon, authenticated;

-- Saves a draft: a new drawing (p_was 0), a change to its draft, or the next revision. p_was is the version it was made from.
create or replace function public.monitor_save_drawing(p_site uuid, p_id text, p_was int, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_d public.monitor_drawings; v_r public.monitor_drawing_revisions; v_body jsonb; v_n int := 1; v_next int := coalesce(p_was, 0) + 1; v_who text := public.monitor_member_name();
  v_number text := left(btrim(coalesce(p_body ->> 'number', '')), 40);
begin
  perform public.monitor_drawing_gate(p_site, array['owner', 'manager', 'technician']);
  v_body := jsonb_build_object('rev', left(btrim(coalesce(p_body ->> 'rev', '')), 20), 'name', left(btrim(coalesce(p_body ->> 'name', '')), 60), 'part', nullif(left(coalesce(p_body ->> 'part', ''), 80), ''),
    'note', nullif(left(btrim(coalesce(p_body ->> 'note', '')), 500), ''), 'link', nullif(left(btrim(coalesce(p_body ->> 'link', '')), 300), ''));
  if v_number = '' then raise exception 'give the drawing its number' using errcode = '22023'; end if;
  if v_body ->> 'rev' = '' then raise exception 'say which revision it is' using errcode = '22023'; end if;
  if v_body ->> 'name' = '' then raise exception 'say what it is a drawing of' using errcode = '22023'; end if;
  perform 1 from public.monitor_sites s where s.id = p_site for no key update;       -- one new number at a time
  select * into v_d from public.monitor_drawings d where d.site_id = p_site and d.id = p_id for update;
  if not found and coalesce(p_was, 0) <> 0 then raise exception 'no such drawing' using errcode = '22023'; end if;
  if exists (select 1 from public.monitor_drawings d where d.site_id = p_site and d.id <> p_id and lower(d.number) = lower(v_number)) then raise exception 'drawing % is already kept', v_number using errcode = '22023'; end if;
  if v_d.id is null then
    if (select count(*) from public.monitor_drawings d where d.site_id = p_site) >= 5000 then raise exception 'this list is full' using errcode = '54000'; end if;
    insert into public.monitor_drawings (site_id, id, number, version) values (p_site, p_id, v_number, 1);
  else
    select * into v_r from public.monitor_drawing_revisions r where r.site_id = p_site and r.drawing = p_id order by r.n desc limit 1;
    if v_d.version = v_next and v_r.state = 'draft' and v_r.body = v_body and v_d.number = v_number then return jsonb_build_object('version', v_d.version, 'n', v_r.n); end if;
    if v_d.version <> coalesce(p_was, 0) then raise exception 'it was changed by %', public.monitor_drawing_last(p_site, p_id) using errcode = '40001'; end if;
    if v_r.state = 'review' then raise exception 'revision % is in review, so it can not be changed', v_r.body ->> 'rev' using errcode = '22023'; end if;
    if v_d.number <> v_number and (v_r.state <> 'draft' or v_r.n > 1) then raise exception 'the number % can not change', v_d.number using errcode = '22023'; end if;
    v_n := case when v_r.state = 'draft' then v_r.n else v_r.n + 1 end;
    if exists (select 1 from public.monitor_drawing_revisions r where r.site_id = p_site and r.drawing = p_id and r.n <> v_n and lower(r.body ->> 'rev') = lower(v_body ->> 'rev')) then
      raise exception 'revision % is already kept', v_body ->> 'rev' using errcode = '22023'; end if;
    if v_n > 200 then raise exception 'this drawing has 200 revisions' using errcode = '54000'; end if;
    if v_next > 5000 then raise exception 'this drawing has been changed too often' using errcode = '54000'; end if;
    update public.monitor_drawings d set version = v_next, number = v_number, at = clock_timestamp() where d.site_id = p_site and d.id = p_id;
  end if;
  insert into public.monitor_drawing_revisions (site_id, drawing, n, body, state, who, user_id) values (p_site, p_id, v_n, v_body, 'draft', v_who, auth.uid())
    on conflict (site_id, drawing, n) do update set body = excluded.body, who = excluded.who, user_id = excluded.user_id, at = excluded.at;
  insert into public.monitor_drawing_events (site_id, drawing, n, state, who, user_id) values (p_site, p_id, v_n, 'draft', v_who, auth.uid());
  return jsonb_build_object('version', v_next, 'n', v_n);
end $$;
revoke all on function public.monitor_save_drawing(uuid, text, int, jsonb) from public, anon;
grant execute on function public.monitor_save_drawing(uuid, text, int, jsonb) to authenticated;

-- One step for one revision: sent for review, sent back, approved (the one before is replaced) or withdrawn.
create or replace function public.monitor_move_drawing(p_site uuid, p_id text, p_version int, p_n int, p_to text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_d public.monitor_drawings; v_r public.monitor_drawing_revisions; v_over int; v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), ''); v_who text := public.monitor_member_name();
begin
  perform public.monitor_drawing_gate(p_site, case when p_to = 'review' then array['owner', 'manager', 'technician'] else array['owner', 'manager'] end);
  select * into v_d from public.monitor_drawings d where d.site_id = p_site and d.id = p_id for update;
  if not found then raise exception 'no such drawing' using errcode = '22023'; end if;
  select * into v_r from public.monitor_drawing_revisions r where r.site_id = p_site and r.drawing = p_id and r.n = p_n;
  if not found then raise exception 'no such revision' using errcode = '22023'; end if;
  if v_r.state = p_to then return jsonb_build_object('version', v_d.version, 'state', v_r.state); end if;
  if v_d.version is distinct from p_version then raise exception 'it was changed by %', public.monitor_drawing_last(p_site, p_id) using errcode = '40001'; end if;
  if not coalesce((p_to = 'review' and v_r.state = 'draft') or (p_to in ('draft', 'approved') and v_r.state = 'review') or (p_to = 'withdrawn' and v_r.state in ('draft', 'review', 'approved')), false) then
    raise exception 'a revision that is % can not be marked %', public.monitor_drawing_word(v_r.state), public.monitor_drawing_word(p_to) using errcode = '22023'; end if;
  if p_to in ('draft', 'withdrawn') and v_note is null then raise exception '%', case p_to when 'draft' then 'say why it goes back' else 'say why it is withdrawn' end using errcode = '22023'; end if;
  if p_to = 'approved' then
    update public.monitor_drawing_revisions r set state = 'replaced' where r.site_id = p_site and r.drawing = p_id and r.state = 'approved' returning r.n into v_over;
    if v_over is not null then insert into public.monitor_drawing_events (site_id, drawing, n, state, note, who, user_id) values (p_site, p_id, v_over, 'replaced', 'By revision ' || (v_r.body ->> 'rev'), v_who, auth.uid()); end if;
  end if;
  update public.monitor_drawing_revisions r set state = p_to where r.site_id = p_site and r.drawing = p_id and r.n = p_n;
  update public.monitor_drawings d set version = d.version + 1, at = clock_timestamp() where d.site_id = p_site and d.id = p_id;
  insert into public.monitor_drawing_events (site_id, drawing, n, state, note, who, user_id) values (p_site, p_id, p_n, p_to, v_note, v_who, auth.uid());
  return jsonb_build_object('version', v_d.version + 1, 'state', p_to);
end $$;
revoke all on function public.monitor_move_drawing(uuid, text, int, int, text, text) from public, anon;
grant execute on function public.monitor_move_drawing(uuid, text, int, int, text, text) to authenticated;

create or replace function public.monitor_list_drawings(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.monitor_drawing_gate(p_site, null);
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'number', d.number, 'version', d.version, 'at', extract(epoch from d.at)::bigint,
      'revisions', (select jsonb_agg(r.body || jsonb_build_object('n', r.n, 'state', r.state, 'by', r.who, 'at', extract(epoch from r.at)::bigint) order by r.n desc) from public.monitor_drawing_revisions r where r.site_id = p_site and r.drawing = d.id),
      'events', (select jsonb_agg(jsonb_build_object('n', x.n, 'state', x.state, 'note', x.note, 'by', x.who, 'at', extract(epoch from x.at)::bigint) order by x.e) from public.monitor_drawing_events x where x.site_id = p_site and x.drawing = d.id))
    order by lower(d.number) collate "C") from public.monitor_drawings d where d.site_id = p_site), '[]');
end $$;
revoke all on function public.monitor_list_drawings(uuid) from public, anon;
grant execute on function public.monitor_list_drawings(uuid) to authenticated;

-- ---- For quotes.sql and plan.sql: p_ref is { drawing, n } -----------------------------------------------------------
create or replace function public.monitor_drawing_label(p_site uuid, p_ref jsonb) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  select d.number || ', revision ' || (r.body ->> 'rev') into v from public.monitor_drawings d join public.monitor_drawing_revisions r on r.site_id = d.site_id and r.drawing = d.id
   where d.site_id = p_site and d.id = p_ref ->> 'drawing' and r.n = (p_ref ->> 'n')::int;
  if not found then raise exception 'that drawing revision is not kept here' using errcode = '22023'; end if;
  return v;
end $$;
revoke all on function public.monitor_drawing_label(uuid, jsonb) from public, anon, authenticated;

-- Refuses a revision that is not the approved one, and holds the drawing so that it stays so until this is saved. null: typed by hand,
-- which can't be checked.
create or replace function public.monitor_drawing_must(p_site uuid, p_ref jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_label text; v_state text; v_now text;
begin
  if coalesce(p_ref, 'null') = 'null' then return; end if;
  perform 1 from public.monitor_drawings d where d.site_id = p_site and d.id = p_ref ->> 'drawing' for share;
  v_label := public.monitor_drawing_label(p_site, p_ref);
  select r.state into v_state from public.monitor_drawing_revisions r where r.site_id = p_site and r.drawing = p_ref ->> 'drawing' and r.n = (p_ref ->> 'n')::int;
  if v_state = 'approved' then return; end if;
  if v_state in ('draft', 'review') then raise exception '% is not approved yet', v_label using errcode = '22023'; end if;
  select r.body ->> 'rev' into v_now from public.monitor_drawing_revisions r where r.site_id = p_site and r.drawing = p_ref ->> 'drawing' and r.state = 'approved';
  raise exception '% was %: save a new version first', v_label, case when v_state = 'withdrawn' or v_now is null then 'withdrawn' else 'replaced by revision ' || v_now end using errcode = '22023';
end $$;
revoke all on function public.monitor_drawing_must(uuid, jsonb) from public, anon, authenticated;
