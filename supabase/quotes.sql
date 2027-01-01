-- Quotes: what the factory offers a customer, in versions. Run after records.sql and drawings.sql, and before team.sql. Safe to re-run.
--
-- A version never changes once saved: a change is the next version, and it needs approving again. Money is whole cents with the
-- currency beside it. Every cost line says where its amount comes from, and one that is not known is kept as not known: such a
-- quote can't go for approval. An accepted quote becomes one order, once. Members reach the tables only through the functions
-- below; who and when come from the signed-in user. monitor/quote.mjs has the same rules for the demos: change both.

do $$ begin
  if to_regclass('public.monitor_drawings') is null then raise exception 'run supabase/drawings.sql first, then this file'; end if;
end $$;

create table if not exists public.monitor_quotes (
  site_id uuid not null references public.monitor_sites (id) on delete cascade,
  id      text not null check (id ~ '^[A-Za-z0-9._:-]{1,60}$'),
  number  int not null,
  version int not null,
  state   text not null check (state in ('request', 'review', 'costed', 'awaiting', 'approved', 'sent', 'accepted', 'lost', 'declined')),   -- expired: worked out from the date
  job     text,                       -- the order it became
  at      timestamptz not null default clock_timestamp(),
  primary key (site_id, id),
  unique (site_id, number)
);
create table if not exists public.monitor_quote_versions (
  site_id uuid not null,
  quote   text not null,
  version int not null check (version > 0),
  body    jsonb not null check (octet_length(body::text) <= 64000),
  who     text not null,
  user_id uuid references auth.users (id) on delete set null,
  at      timestamptz not null default clock_timestamp(),
  primary key (site_id, quote, version),
  foreign key (site_id, quote) references public.monitor_quotes (site_id, id) on delete cascade
);
create table if not exists public.monitor_quote_events (
  n       bigint generated always as identity primary key,
  site_id uuid not null,
  quote   text not null,
  version int not null,
  state   text not null,
  note    text,
  who     text not null,
  user_id uuid references auth.users (id) on delete set null,
  at      timestamptz not null default clock_timestamp(),
  foreign key (site_id, quote) references public.monitor_quotes (site_id, id) on delete cascade
);
create index if not exists monitor_quote_events_one on public.monitor_quote_events (site_id, quote, n);
alter table public.monitor_quotes enable row level security;             -- no policies: reached only through the functions below
alter table public.monitor_quote_versions enable row level security;
alter table public.monitor_quote_events enable row level security;
revoke all on public.monitor_quotes, public.monitor_quote_versions, public.monitor_quote_events from anon, authenticated;

-- A member of the site; once roles are on (team.sql), its owner or a manager, for reading too: a quote shows costs and margin.
create or replace function public.monitor_quote_gate(p_site uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not public.is_site_member(p_site) then raise exception 'no such site' using errcode = '42501'; end if;
  if to_regprocedure('public.monitor_team_allow(uuid, text[])') is not null then
    execute 'select public.monitor_team_allow($1, $2)' using p_site, array['owner', 'manager']; end if;
end $$;
revoke all on function public.monitor_quote_gate(uuid) from public, anon, authenticated;

create or replace function public.monitor_quote_date(p text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p ~ '^\d{4}-\d{2}-\d{2}$' then return to_char(p::date, 'YYYY-MM-DD'); end if;
  return null;
exception when others then return null;
end $$;
revoke all on function public.monitor_quote_date(text) from public, anon, authenticated;

create or replace function public.monitor_quote_today(p_site uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_tz text := (select coalesce(s.settings ->> 'timezone', 'Europe/Dublin') from public.monitor_sites s where s.id = p_site);
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = v_tz) then v_tz := 'Europe/Dublin'; end if;
  return to_char(now() at time zone v_tz, 'YYYY-MM-DD');
end $$;
revoke all on function public.monitor_quote_today(uuid) from public, anon, authenticated;

-- What is kept of what was sent, or refused with what is wrong with it. A kind of cost every job has (material, machine, labour) that
-- was left out is added as not known.
create or replace function public.monitor_quote_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v jsonb; l jsonb; k text; v_lines jsonb := '[]'; v_what text; v_source text; v_known boolean;
  whole constant numeric := 100000000000;
begin
  v := jsonb_build_object('customer', left(btrim(coalesce(p ->> 'customer', '')), 60), 'name', left(btrim(coalesce(p ->> 'name', '')), 60), 'part', nullif(left(coalesce(p ->> 'part', ''), 80), ''),
    'drawing', nullif(left(btrim(coalesce(p ->> 'drawing', '')), 80), ''), 'notes', nullif(left(btrim(coalesce(p ->> 'notes', '')), 1000), ''),
    'delivery', public.monitor_quote_date(p ->> 'delivery'), 'valid', public.monitor_quote_date(p ->> 'valid'), 'currency', 'EUR');
  if v ->> 'customer' = '' then raise exception 'say who it is for' using errcode = '22023'; end if;
  if v ->> 'name' = '' then raise exception 'say what is being quoted' using errcode = '22023'; end if;
  if jsonb_typeof(p -> 'qty') is distinct from 'number' or (p ->> 'qty')::numeric not between 1 and 10000000 or (p ->> 'qty')::numeric <> trunc((p ->> 'qty')::numeric) then
    raise exception 'the quantity needs to be a whole number above 0' using errcode = '22023'; end if;
  if coalesce(p ->> 'currency', 'EUR') <> 'EUR' then raise exception 'quotes are kept in euro' using errcode = '22023'; end if;
  if coalesce(p -> 'each', 'null') <> 'null' and (jsonb_typeof(p -> 'each') <> 'number' or (p ->> 'each')::numeric not between 1 and whole or (p ->> 'each')::numeric <> trunc((p ->> 'each')::numeric)) then
    raise exception 'the price needs to be whole cents, above 0' using errcode = '22023'; end if;
  v := v || jsonb_build_object('qty', (p ->> 'qty')::bigint, 'each', (p ->> 'each')::bigint, 'revision', null);
  if jsonb_typeof(p #> '{revision,drawing}') = 'string' and p #>> '{revision,n}' ~ '^[1-9]\d{0,5}$' and jsonb_typeof(p #> '{revision,n}') = 'number' then
    v := v || jsonb_build_object('revision', jsonb_build_object('drawing', p #> '{revision,drawing}', 'n', p #> '{revision,n}')); end if;
  if jsonb_typeof(p -> 'lines') = 'array' then
    if jsonb_array_length(p -> 'lines') > 100 then raise exception 'a quote can have 100 cost lines' using errcode = '22023'; end if;
    for l in select x from jsonb_array_elements(p -> 'lines') with ordinality y(x, n) order by n loop
      if coalesce(l ->> 'kind', '') not in ('material', 'machine', 'labour', 'tooling', 'outside', 'energy', 'delivery', 'overhead', 'other') then
        raise exception 'a cost line is of a kind that is not kept' using errcode = '22023'; end if;
      v_what := left(btrim(coalesce(l ->> 'what', '')), 80); v_source := nullif(left(btrim(coalesce(l ->> 'source', '')), 300), ''); v_known := coalesce(l -> 'cents', 'null') <> 'null';
      if v_known and (jsonb_typeof(l -> 'cents') <> 'number' or (l ->> 'cents')::numeric not between 0 and whole or (l ->> 'cents')::numeric <> trunc((l ->> 'cents')::numeric)) then
        raise exception 'the cost of % needs to be whole cents', coalesce(nullif(v_what, ''), l ->> 'kind') using errcode = '22023'; end if;
      if v_known and (v_source is null or coalesce(l ->> 'basis', '') not in ('measured', 'calculated', 'estimated') or public.monitor_quote_date(l ->> 'date') is null) then
        raise exception 'say where the cost of % comes from', coalesce(nullif(v_what, ''), l ->> 'kind') using errcode = '22023'; end if;
      v_lines := v_lines || jsonb_build_object('kind', l ->> 'kind', 'what', v_what, 'cents', (l ->> 'cents')::bigint, 'currency', 'EUR', 'source', v_source,
        'basis', case when v_known then l ->> 'basis' end, 'date', public.monitor_quote_date(l ->> 'date'),
        'drawing', case when v_known then nullif(left(btrim(coalesce(l ->> 'drawing', '')), 80), '') end);   -- the drawing this cost was worked out for
    end loop;
  end if;
  foreach k in array array['material', 'machine', 'labour'] loop
    if not exists (select 1 from jsonb_array_elements(v_lines) x where x ->> 'kind' = k) then
      v_lines := v_lines || jsonb_build_object('kind', k, 'what', '', 'cents', null, 'currency', 'EUR', 'source', null, 'basis', null, 'date', null, 'drawing', null); end if;
  end loop;
  return v || jsonb_build_object('lines', v_lines);
end $$;
revoke all on function public.monitor_quote_clean(jsonb) from public, anon, authenticated;

-- Whether a cost counts: it is known, and for this quote's drawing (MSI-012). A line kept before costs said which one is for its own quote's.
create or replace function public.monitor_quote_counts(p jsonb, l jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select l ->> 'cents' is not null and (not l ? 'drawing' or l ->> 'drawing' is not distinct from p ->> 'drawing')
$$;
revoke all on function public.monitor_quote_counts(jsonb, jsonb) from public, anon, authenticated;

-- Where a version stands before anyone has decided on it.
create or replace function public.monitor_quote_stage(p jsonb) returns text
language sql immutable set search_path = '' as $$
  select case when p ->> 'drawing' is not null and p ->> 'delivery' is not null and p ->> 'valid' is not null and p ->> 'each' is not null
      and not exists (select 1 from jsonb_array_elements(p -> 'lines') l where not public.monitor_quote_counts(p, l)) then 'costed'
    when p ->> 'each' is not null or exists (select 1 from jsonb_array_elements(p -> 'lines') l where l ->> 'cents' is not null) then 'review' else 'request' end
$$;
revoke all on function public.monitor_quote_stage(jsonb) from public, anon, authenticated;

create or replace function public.monitor_quote_word(p text) returns text
language sql immutable set search_path = '' as $$
  select case p when 'request' then 'a request' when 'review' then 'in review' when 'awaiting' then 'awaiting approval' else p end
$$;
revoke all on function public.monitor_quote_word(text) from public, anon, authenticated;

-- Saves the next version, given the one it was made from (0: a new quote). The same save sent twice is kept once.
create or replace function public.monitor_save_quote(p_site uuid, p_id text, p_was int, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_q public.monitor_quotes; v_last public.monitor_quote_versions; v_body jsonb; v_state text; v_who text := public.monitor_member_name(); v_next int := coalesce(p_was, 0) + 1;
begin
  perform public.monitor_quote_gate(p_site);
  v_body := public.monitor_quote_clean(p_body);
  if v_body -> 'revision' <> 'null' then v_body := v_body || jsonb_build_object('drawing', public.monitor_drawing_label(p_site, v_body -> 'revision')); end if;
  v_state := public.monitor_quote_stage(v_body);
  perform 1 from public.monitor_sites s where s.id = p_site for no key update;       -- numbers are given one at a time
  select * into v_q from public.monitor_quotes q where q.site_id = p_site and q.id = p_id for update;
  if found then
    select * into v_last from public.monitor_quote_versions x where x.site_id = p_site and x.quote = p_id and x.version = v_q.version;
    if v_q.version = v_next and v_last.body = v_body then return jsonb_build_object('number', v_q.number, 'version', v_q.version, 'state', v_q.state); end if;
    if v_q.version <> coalesce(p_was, 0) then raise exception 'version % was saved by %', v_q.version, v_last.who using errcode = '40001'; end if;
    if v_q.state in ('accepted', 'declined') then raise exception 'this quote is %, so it can not be changed', v_q.state using errcode = '22023'; end if;
    if v_next > 500 then raise exception 'this quote has 500 versions: start a new one' using errcode = '54000'; end if;
    update public.monitor_quotes q set version = v_next, state = v_state, at = clock_timestamp() where q.site_id = p_site and q.id = p_id returning * into v_q;
  else
    if coalesce(p_was, 0) <> 0 then raise exception 'no such quote' using errcode = '22023'; end if;
    if (select count(*) from public.monitor_quotes q where q.site_id = p_site) >= 5000 then raise exception 'this list is full' using errcode = '54000'; end if;
    insert into public.monitor_quotes (site_id, id, number, version, state)
    values (p_site, p_id, coalesce((select max(q.number) from public.monitor_quotes q where q.site_id = p_site), 0) + 1, 1, v_state) returning * into v_q;
  end if;
  insert into public.monitor_quote_versions (site_id, quote, version, body, who, user_id) values (p_site, p_id, v_next, v_body, v_who, auth.uid());
  return jsonb_build_object('number', v_q.number, 'version', v_q.version, 'state', v_q.state);
end $$;
revoke all on function public.monitor_save_quote(uuid, text, int, jsonb) from public, anon;
grant execute on function public.monitor_save_quote(uuid, text, int, jsonb) to authenticated;

-- One step for one exact version: sent for approval, approved, sent back, marked sent, lost or declined. Marking it sent sends nothing.
create or replace function public.monitor_move_quote(p_site uuid, p_id text, p_version int, p_to text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_q public.monitor_quotes; v_last public.monitor_quote_versions; v_now text; v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
begin
  perform public.monitor_quote_gate(p_site);
  select * into v_q from public.monitor_quotes q where q.site_id = p_site and q.id = p_id for update;
  if not found then raise exception 'no such quote' using errcode = '22023'; end if;
  select * into v_last from public.monitor_quote_versions x where x.site_id = p_site and x.quote = p_id and x.version = v_q.version;
  if v_q.version is distinct from p_version then raise exception 'version % was saved by %', v_q.version, v_last.who using errcode = '40001'; end if;
  v_now := case when v_q.state = 'sent' and v_last.body ->> 'valid' < public.monitor_quote_today(p_site) then 'expired' else v_q.state end;
  if v_now = p_to then return jsonb_build_object('state', v_now); end if;
  if not coalesce((p_to = 'awaiting' and v_now = 'costed') or (p_to = 'approved' and v_now = 'awaiting') or (p_to = 'costed' and v_now = 'awaiting') or (p_to = 'sent' and v_now = 'approved')
      or (p_to = 'lost' and v_now in ('sent', 'expired')) or (p_to = 'declined' and v_now in ('request', 'review', 'costed', 'awaiting', 'approved')), false) then
    raise exception 'a quote that is % can not be marked %', public.monitor_quote_word(v_now), public.monitor_quote_word(p_to) using errcode = '22023'; end if;
  if p_to = 'costed' and v_note is null then raise exception 'say why it goes back' using errcode = '22023'; end if;
  if p_to = 'sent' and v_last.body ->> 'valid' < public.monitor_quote_today(p_site) then raise exception 'the date it is valid until has passed' using errcode = '22023'; end if;
  if p_to in ('awaiting', 'approved', 'sent') then perform public.monitor_drawing_must(p_site, v_last.body -> 'revision'); end if;
  update public.monitor_quotes q set state = p_to, at = clock_timestamp() where q.site_id = p_site and q.id = p_id;
  insert into public.monitor_quote_events (site_id, quote, version, state, note, who, user_id) values (p_site, p_id, p_version, p_to, v_note, public.monitor_member_name(), auth.uid());
  return jsonb_build_object('state', p_to);
end $$;
revoke all on function public.monitor_move_quote(uuid, text, int, text, text) from public, anon;
grant execute on function public.monitor_move_quote(uuid, text, int, text, text) to authenticated;

-- The customer said yes: the quote is accepted and its order goes on the list, both or neither, and once however often it is sent.
create or replace function public.monitor_accept_quote(p_site uuid, p_id text, p_version int, p_robot text, p_start text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_q public.monitor_quotes; v_last public.monitor_quote_versions; v_jobs jsonb; v_job text; b jsonb;
begin
  perform public.monitor_quote_gate(p_site);
  select case when jsonb_typeof(s.settings -> 'jobs') = 'array' then s.settings -> 'jobs' else '[]' end into v_jobs from public.monitor_sites s where s.id = p_site for no key update;
  select * into v_q from public.monitor_quotes q where q.site_id = p_site and q.id = p_id for update;
  if not found then raise exception 'no such quote' using errcode = '22023'; end if;
  select * into v_last from public.monitor_quote_versions x where x.site_id = p_site and x.quote = p_id and x.version = v_q.version;
  if v_q.version is distinct from p_version then raise exception 'version % was saved by %', v_q.version, v_last.who using errcode = '40001'; end if;
  if v_q.state = 'accepted' then return jsonb_build_object('job', v_q.job); end if;
  b := v_last.body;
  if v_q.state <> 'sent' then raise exception 'a quote that is % can not be marked accepted', public.monitor_quote_word(v_q.state) using errcode = '22023'; end if;
  if b ->> 'valid' < public.monitor_quote_today(p_site) then raise exception 'it was valid until %: save a new version first', b ->> 'valid' using errcode = '22023'; end if;
  perform public.monitor_drawing_must(p_site, b -> 'revision');
  if public.monitor_job_time(p_start) is null or coalesce(p_robot, '') !~ '^[^\s].{0,79}$' then raise exception 'choose the cell and the start' using errcode = '22023'; end if;
  if jsonb_array_length(v_jobs) >= 30 then raise exception 'there are 30 orders on the list: take a finished one off first' using errcode = '54000'; end if;
  v_job := 'q' || v_q.number;
  update public.monitor_sites s set settings = jsonb_set(s.settings, '{jobs}', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id', v_job, 'name', b -> 'name', 'customer', b -> 'customer', 'part', b -> 'part',
    'qty', b -> 'qty', 'robot', p_robot, 'start', p_start, 'due', b -> 'delivery', 'quote', jsonb_build_object('id', p_id, 'number', v_q.number, 'version', v_q.version, 'drawing', b -> 'drawing')))) || v_jobs) where s.id = p_site;
  update public.monitor_quotes q set state = 'accepted', job = v_job, at = clock_timestamp() where q.site_id = p_site and q.id = p_id;
  insert into public.monitor_quote_events (site_id, quote, version, state, who, user_id) values (p_site, p_id, p_version, 'accepted', public.monitor_member_name(), auth.uid());
  return jsonb_build_object('job', v_job);
end $$;
revoke all on function public.monitor_accept_quote(uuid, text, int, text, text) from public, anon;
grant execute on function public.monitor_accept_quote(uuid, text, int, text, text) to authenticated;

-- The price agreed stays in the quote, which only an owner or a manager may read: every member can read the settings. It is taken off an
-- order whoever writes the list: an older page still open, an API key, a file. The rest of the list is kept as it came. undo-price.sql is the way back.
create or replace function public.monitor_no_price() returns trigger
language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(new.settings -> 'jobs') = 'array' then
    new.settings := jsonb_set(new.settings, '{jobs}', coalesce((select jsonb_agg(case when jsonb_typeof(j -> 'quote') = 'object' then jsonb_set(j, '{quote}', (j -> 'quote') - 'each') else j end order by n)
      from jsonb_array_elements(new.settings -> 'jobs') with ordinality t(j, n)), '[]'));
  end if;
  return new;
end $$;
revoke all on function public.monitor_no_price() from public, anon, authenticated;
drop trigger if exists monitor_no_price on public.monitor_sites;
create trigger monitor_no_price before insert or update of settings on public.monitor_sites
  for each row when (jsonb_path_exists(new.settings, '$.jobs[*].quote.each')) execute function public.monitor_no_price();
update public.monitor_sites set settings = settings where jsonb_path_exists(settings, '$.jobs[*].quote.each');

-- Every quote with its newest version; given one, all of its versions and every step taken with it.
create or replace function public.monitor_list_quotes(p_site uuid, p_id text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_today text;
begin
  perform public.monitor_quote_gate(p_site);
  v_today := public.monitor_quote_today(p_site);
  return coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'number', q.number, 'version', q.version, 'job', q.job, 'at', extract(epoch from q.at)::bigint,
      'state', case when q.state = 'sent' and v.body ->> 'valid' < v_today then 'expired' else q.state end,
      'versions', (select jsonb_agg(jsonb_build_object('version', x.version, 'body', x.body, 'by', x.who, 'at', extract(epoch from x.at)::bigint) order by x.version desc)
        from public.monitor_quote_versions x where x.site_id = p_site and x.quote = q.id and (x.version = q.version or p_id is not null)),
      'events', coalesce((select jsonb_agg(jsonb_build_object('version', e.version, 'state', e.state, 'note', e.note, 'by', e.who, 'at', extract(epoch from e.at)::bigint) order by e.n)
        from public.monitor_quote_events e where e.site_id = p_site and e.quote = q.id and p_id is not null), '[]')) order by q.number desc)
    from public.monitor_quotes q join public.monitor_quote_versions v on v.site_id = q.site_id and v.quote = q.id and v.version = q.version
    where q.site_id = p_site and (p_id is null or q.id = p_id)), '[]');
end $$;
revoke all on function public.monitor_list_quotes(uuid, text) from public, anon;
grant execute on function public.monitor_list_quotes(uuid, text) to authenticated;
