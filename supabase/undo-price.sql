-- The way back from the agreed price staying in the quote (quotes.sql, monitor_no_price): an order carries its price again, where every member
-- can read it. The app of before needs it there. It runs whole or not at all. Safe to re-run; quotes.sql can be run again after it.
begin;
drop trigger if exists monitor_no_price on public.monitor_sites;
drop function if exists public.monitor_no_price();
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
    'qty', b -> 'qty', 'robot', p_robot, 'start', p_start, 'due', b -> 'delivery', 'quote', jsonb_build_object('id', p_id, 'number', v_q.number, 'version', v_q.version, 'each', b -> 'each', 'drawing', b -> 'drawing')))) || v_jobs) where s.id = p_site;
  update public.monitor_quotes q set state = 'accepted', job = v_job, at = clock_timestamp() where q.site_id = p_site and q.id = p_id;
  insert into public.monitor_quote_events (site_id, quote, version, state, who, user_id) values (p_site, p_id, p_version, 'accepted', public.monitor_member_name(), auth.uid());
  return jsonb_build_object('job', v_job);
end $$;
revoke all on function public.monitor_accept_quote(uuid, text, int, text, text) from public, anon;
grant execute on function public.monitor_accept_quote(uuid, text, int, text, text) to authenticated;
-- The price of the version that was accepted, put back on each order that names it.
update public.monitor_sites s set settings = jsonb_set(s.settings, '{jobs}', (select jsonb_agg(case when v.body -> 'each' is not null then jsonb_set(j, '{quote,each}', v.body -> 'each') else j end order by n)
    from jsonb_array_elements(s.settings -> 'jobs') with ordinality t(j, n)
    left join public.monitor_quote_versions v on v.site_id = s.id and v.quote = j -> 'quote' ->> 'id' and v.version::text = j -> 'quote' ->> 'version'))
  where jsonb_typeof(s.settings -> 'jobs') = 'array' and jsonb_path_exists(s.settings, '$.jobs[*].quote.id');
commit;
