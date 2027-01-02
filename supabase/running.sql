-- Running the work: the instruction each step is worked to, with its revisions, and the handover one shift signs to the next. Run after
-- records.sql and holds.sql, and before stepwork.sql, which asks monitor_step_method what a step is worked to. Safe to re-run;
-- undo-running.sql is the way back. monitor/methods.mjs and monitor/handover.mjs keep the same rules for demos;
-- supabase/tests/running-same.mjs puts the same requests to both.
--
-- They are records (records.sql) of the kinds method and handover. Each revision of an instruction is a record of its own: once approved it
-- never changes. Who wrote, approved, gave or took, and when, is written here and never taken from what was sent. Who may approve is in team.sql.

do $$ begin
  if to_regprocedure('public.monitor_order_hold(uuid, text)') is null then raise exception 'run supabase/holds.sql first, then this file'; end if;
end $$;

-- Text that says something, in up to p_most characters.
create or replace function public.monitor_said(p jsonb, p_most int) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(jsonb_typeof(p) = 'string' and length(public.monitor_trim(p #>> '{}')) between 1 and p_most, false) $$;
revoke all on function public.monitor_said(jsonb, int) from public, anon, authenticated;
-- The length of what was typed; nothing, or no text at all, is 0.
create or replace function public.monitor_typed(p jsonb) returns int
language sql immutable set search_path = '' as $$ select case when jsonb_typeof(p) = 'string' then length(public.monitor_trim(p #>> '{}')) else 0 end $$;
revoke all on function public.monitor_typed(jsonb) from public, anon, authenticated;
create or replace function public.monitor_whole(p jsonb) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(case when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric % 1 = 0 end, false) $$;
revoke all on function public.monitor_whole(jsonb) from public, anon, authenticated;

-- ---- Instructions -------------------------------------------------------------------------------------------------------
create or replace function public.monitor_method_content_no(p jsonb) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if not public.monitor_said(p -> 'title', 80) then return 'give the instruction a title, in up to 80 characters'; end if;
  if jsonb_typeof(p -> 'lines') is distinct from 'array' then return 'write 1 to 30 lines, each up to 300 characters'; end if;
  if jsonb_array_length(p -> 'lines') not between 1 and 30 or exists (select 1 from jsonb_array_elements(p -> 'lines') l where not public.monitor_said(l, 300)) then return 'write 1 to 30 lines, each up to 300 characters'; end if;
  if jsonb_typeof(p -> 'checks') is distinct from 'array' then return 'each check says what to look at, and its limits as numbers, the lower one first'; end if;
  if jsonb_array_length(p -> 'checks') > 10 or exists (select 1 from jsonb_array_elements(p -> 'checks') c where not public.monitor_said(c -> 'what', 80) or jsonb_typeof(c -> 'unit') is distinct from 'string' or public.monitor_typed(c -> 'unit') > 12
      or coalesce(jsonb_typeof(c -> 'low'), '') not in ('null', 'number') or coalesce(jsonb_typeof(c -> 'high'), '') not in ('null', 'number')
      or case when jsonb_typeof(c -> 'low') = 'number' and jsonb_typeof(c -> 'high') = 'number' then (c ->> 'low')::numeric > (c ->> 'high')::numeric else false end) then
    return 'each check says what to look at, and its limits as numbers, the lower one first'; end if;
  if (case when (p ->> 'n')::numeric > 1 then not public.monitor_said(p -> 'note', 300) else public.monitor_typed(p -> 'note') > 300 end) then return 'say what changed since the last revision, in up to 300 characters'; end if;
  return null;
end $$;
revoke all on function public.monitor_method_content_no(jsonb) from public, anon, authenticated;
-- What people read, to tell whether any of it changed.
create or replace function public.monitor_method_content(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_array(p -> 'title', p -> 'lines', case when jsonb_typeof(p -> 'checks') = 'array' then coalesce((select jsonb_agg(jsonb_build_array(c -> 'what', c -> 'unit', c -> 'low', c -> 'high') order by k) from jsonb_array_elements(p -> 'checks') with ordinality x (c, k)), '[]') end, coalesce(p -> 'note', 'null'))
$$;
revoke all on function public.monitor_method_content(jsonb) from public, anon, authenticated;

-- What a step of a part, done at that station, is worked to: the newest revision that was approved, whether or not it was withdrawn since.
create or replace function public.monitor_step_method(p_site uuid, p_part text, p_step int, p_station text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'n', r.body -> 'n', 'state', r.body ->> 'state', 'checks', r.body -> 'checks') from public.monitor_records r
   where r.site_id = p_site and r.kind = 'method' and r.body ->> 'part' = p_part and r.body -> 'step' = to_jsonb(p_step) and r.body ->> 'station' = p_station and r.body ->> 'state' in ('approved', 'withdrawn')
   order by (r.body ->> 'n')::numeric desc limit 1
$$;
revoke all on function public.monitor_step_method(uuid, text, int, text) from public, anon, authenticated;

-- Why what was found does not pass; null when it does. A check with no limits is looked at: true when it is right.
create or replace function public.monitor_checks_no(p_checks jsonb, p_found jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare c jsonb; f jsonb; k int := 0; v_look boolean; v_out text;
begin
  if jsonb_typeof(p_found) is distinct from 'array' then return 'say what you found for each check'; end if;
  if jsonb_array_length(p_found) <> jsonb_array_length(p_checks) then return 'say what you found for each check'; end if;
  for c in select * from jsonb_array_elements(p_checks) loop
    f := p_found -> k; k := k + 1; v_look := c -> 'low' = 'null' and c -> 'high' = 'null';
    if jsonb_typeof(f) <> (case when v_look then 'boolean' else 'number' end) then return 'say what you found for each check'; end if;
    if v_out is null and (case when v_look then f = 'false' else coalesce((f #>> '{}')::numeric < (c ->> 'low')::numeric, false) or coalesce((f #>> '{}')::numeric > (c ->> 'high')::numeric, false) end) then
      v_out := format('%s is outside its limits: send the step back instead', c ->> 'what'); end if;
  end loop;
  return v_out;
end $$;
revoke all on function public.monitor_checks_no(jsonb, jsonb) from public, anon, authenticated;

create or replace function public.monitor_keep_method(p_site uuid, p_id text, p_was jsonb, p_now jsonb, p_who text, p_at bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_no text; v_open jsonb; v_next numeric; v_from jsonb; v_state text := p_now ->> 'state'; v_old text := p_was ->> 'state'; v_draft boolean; v_same boolean;
begin
  if p_was is null then
    if not public.monitor_said(p_now -> 'part', 70) then v_no := 'choose the part it is for';
    elsif not public.monitor_whole(p_now -> 'step') or not public.monitor_said(p_now -> 'station', 80) then v_no := 'choose the step it is for';
    elsif (p_now ->> 'step')::numeric not between 1 and 100 then v_no := 'choose the step it is for';
    elsif v_state is distinct from 'draft' then v_no := 'a new instruction is a draft until someone approves it';
    else
      select coalesce(max((r.body ->> 'n')::numeric), 0) + 1, (array_agg(r.body order by r.body ->> 'n') filter (where r.body ->> 'state' in ('draft', 'review')))[1] into v_next, v_open
        from public.monitor_records r where r.site_id = p_site and r.kind = 'method' and r.body ->> 'part' = p_now ->> 'part' and r.body -> 'step' = p_now -> 'step';
      if v_open is not null then v_no := format('revision %s is still open: finish it or remove it first', v_open ->> 'n');
      elsif p_now -> 'n' is distinct from to_jsonb(v_next) then v_no := format('revision %s is the next one for this step', v_next);
      elsif p_id <> format('%s.%s.%s', p_now ->> 'part', p_now ->> 'step', p_now ->> 'n') then v_no := 'this id does not belong to that revision';
      else v_no := public.monitor_method_content_no(p_now); end if;
    end if;
  elsif (p_was -> 'part', p_was -> 'step', p_was -> 'station', p_was -> 'n') is distinct from (p_now -> 'part', p_now -> 'step', p_now -> 'station', p_now -> 'n') then
    v_no := 'an instruction stays with its step: write another for another step';
  else
    v_same := public.monitor_method_content(p_was) = public.monitor_method_content(p_now);
    if v_old = 'draft' then v_no := case when v_state in ('draft', 'review') then public.monitor_method_content_no(p_now) else 'send it for approval first' end;
    elsif v_old = 'review' then
      v_no := case when v_same is not true then 'it is in review, so it can not be changed: send it back first' when v_state = 'approved' then null when v_state is distinct from 'draft' then 'approve it or send it back'
        when public.monitor_said(p_now -> 'why', 300) then null else 'say why it goes back, in up to 300 characters' end;
    elsif v_old = 'withdrawn' then v_no := 'it was withdrawn: write the next revision';
    elsif v_same is not true or v_state is distinct from 'withdrawn' then v_no := 'an approved instruction does not change: write the next revision';
    elsif not public.monitor_said(p_now -> 'why', 300) then v_no := 'say why it is withdrawn, in up to 300 characters'; end if;
  end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  v_draft := v_old is null or v_old = 'draft'; v_from := case when v_draft then p_now else p_was end;
  return jsonb_build_object('part', public.monitor_trim(p_now ->> 'part'), 'step', p_now -> 'step', 'station', public.monitor_trim(p_now ->> 'station'), 'n', p_now -> 'n', 'title', public.monitor_trim(v_from ->> 'title'),
    'lines', (select jsonb_agg(public.monitor_trim(l) order by k) from jsonb_array_elements_text(v_from -> 'lines') with ordinality x (l, k)),
    'checks', coalesce((select jsonb_agg(jsonb_build_object('what', public.monitor_trim(c ->> 'what'), 'unit', public.monitor_trim(c ->> 'unit'), 'low', c -> 'low', 'high', c -> 'high') order by k) from jsonb_array_elements(v_from -> 'checks') with ordinality x (c, k)), '[]'),
    'note', case when public.monitor_typed(v_from -> 'note') > 0 then public.monitor_trim(v_from ->> 'note') end, 'state', v_state,
    'why', case when v_old = 'review' and v_state = 'draft' or v_state = 'withdrawn' then public.monitor_trim(p_now ->> 'why') when v_old = 'draft' and v_state = 'draft' then p_was ->> 'why' end,
    'writtenBy', case when v_draft then p_who else p_was ->> 'writtenBy' end, 'writtenAt', case when v_draft then to_jsonb(p_at) else p_was -> 'writtenAt' end,
    'approvedBy', case when v_state = 'approved' then p_who else p_was ->> 'approvedBy' end, 'approvedAt', case when v_state = 'approved' then to_jsonb(p_at) else p_was -> 'approvedAt' end,
    'endedBy', case when v_state = 'withdrawn' then p_who end, 'endedAt', case when v_state = 'withdrawn' then p_at end);
end $$;
revoke all on function public.monitor_keep_method(uuid, text, jsonb, jsonb, text, bigint) from public, anon, authenticated;

-- ---- Handovers ------------------------------------------------------------------------------------------------------------
create or replace function public.monitor_keep_handover(p_was jsonb, p_now jsonb, p_who text, p_at bigint) returns jsonb
language plpgsql immutable security definer set search_path = '' as $$
declare v_no text; v_take boolean := p_was is not null and p_now ->> 'state' is not distinct from 'taken';
begin
  if p_was ->> 'state' = 'taken' then v_no := 'this handover was taken over already';
  elsif not public.monitor_whole(p_now -> 'from') or not public.monitor_whole(p_now -> 'to') then v_no := 'say which shift it is for';
  elsif (p_now ->> 'from')::numeric >= (p_now ->> 'to')::numeric or p_was is not null and (p_was -> 'from', p_was -> 'to') is distinct from (p_now -> 'from', p_now -> 'to') then v_no := 'say which shift it is for';
  elsif v_take then
    v_no := case when not public.monitor_said(p_now -> 'taker', 60) then 'say who is taking over' when lower(public.monitor_trim(p_now ->> 'taker')) = lower(p_was ->> 'giver') then 'the person taking over must be someone else'
      when public.monitor_typed(p_now -> 'takerNote') > 1000 then 'keep the note to 1,000 characters' end;
  elsif p_now ->> 'state' is distinct from 'given' then v_no := 'a handover is given before it is taken over';
  elsif not public.monitor_said(p_now -> 'giver', 60) then v_no := 'say who is handing over';
  elsif public.monitor_typed(p_now -> 'note') > 1000 then v_no := 'keep the note to 1,000 characters';
  elsif jsonb_typeof(p_now -> 'open') is distinct from 'array' then v_no := 'say what is open as up to 60 lines';
  elsif jsonb_array_length(p_now -> 'open') > 60 or exists (select 1 from jsonb_array_elements(p_now -> 'open') x where not public.monitor_said(x -> 'text', 300) or jsonb_typeof(x -> 'href') is distinct from 'string' or length(x ->> 'href') > 300) then v_no := 'say what is open as up to 60 lines'; end if;
  if v_no is not null then raise exception '%', v_no using errcode = '22023'; end if;
  if v_take then return p_was || jsonb_build_object('state', 'taken', 'taker', public.monitor_trim(p_now ->> 'taker'), 'takerNote', case when public.monitor_typed(p_now -> 'takerNote') > 0 then public.monitor_trim(p_now ->> 'takerNote') else '' end, 'tookAccount', p_who, 'tookAt', p_at); end if;
  return jsonb_build_object('shift', case when public.monitor_typed(p_now -> 'shift') > 0 then left(public.monitor_trim(p_now ->> 'shift'), 60) else '' end, 'from', p_now -> 'from', 'to', p_now -> 'to', 'giver', public.monitor_trim(p_now ->> 'giver'),
    'note', case when public.monitor_typed(p_now -> 'note') > 0 then public.monitor_trim(p_now ->> 'note') else '' end,
    'open', coalesce((select jsonb_agg(jsonb_build_object('text', public.monitor_trim(x ->> 'text'), 'href', x ->> 'href') order by k) from jsonb_array_elements(p_now -> 'open') with ordinality o (x, k)), '[]'),
    'state', 'given', 'gaveAccount', p_who, 'gaveAt', p_at, 'taker', null, 'takerNote', '', 'tookAccount', null, 'tookAt', null);
end $$;
revoke all on function public.monitor_keep_handover(jsonb, jsonb, text, bigint) from public, anon, authenticated;

-- ---- Every way in ----------------------------------------------------------------------------------------------------------
-- The site's row is held, as a report at a step holds it, so a revision can't be approved between what a report was checked against and its being kept.
create or replace function public.monitor_guard_running() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_site uuid := case when tg_op = 'DELETE' then old.site_id else new.site_id end; v_who text; v_now bigint := floor(extract(epoch from clock_timestamp())); v_was jsonb := case when tg_op = 'INSERT' then null else old.body end;
begin
  perform 1 from public.monitor_sites s where s.id = v_site for no key update;
  if not found then return case when tg_op = 'DELETE' then old else new end; end if;   -- the site itself is being removed
  if tg_op = 'DELETE' then
    if old.kind = 'handover' then raise exception 'a handover can not be removed' using errcode = '42501'; end if;
    if old.body ->> 'state' <> 'draft' then raise exception 'an instruction that was sent for approval stays on record: withdraw it instead' using errcode = '42501'; end if;
    return old;
  end if;
  v_who := case when auth.uid() is null then 'Halberd' else public.monitor_member_name() end;
  new.body := case when new.kind = 'method' then public.monitor_keep_method(v_site, new.id, v_was, new.body, v_who, v_now) else public.monitor_keep_handover(v_was, new.body, v_who, v_now) end;
  return new;
end $$;
revoke all on function public.monitor_guard_running() from public, anon, authenticated;
drop trigger if exists monitor_guard_running on public.monitor_records;
create trigger monitor_guard_running before insert or update of body on public.monitor_records
  for each row when (new.kind in ('method', 'handover')) execute function public.monitor_guard_running();
drop trigger if exists monitor_guard_running_gone on public.monitor_records;
create trigger monitor_guard_running_gone before delete on public.monitor_records
  for each row when (old.kind in ('method', 'handover')) execute function public.monitor_guard_running();
