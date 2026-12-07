-- Email alerts: one short email to you for each new request (orders, sourcing) and lead (sell, want, notify).
-- Run after schema.sql, in the Supabase SQL editor. Safe to re-run.
--
-- Sent through Resend (resend.com, free plan: 100 emails a day). The API key and your email address are stored
-- in Supabase Vault, never in this file or the repository. Store them once, in the SQL editor:
--   select vault.create_secret('re_...your Resend API key...', 'resend_api_key');
--   select vault.create_secret('you@example.com', 'alert_email');
-- To change one later: select vault.update_secret(id, 'new value') from vault.secrets where name = 'alert_email';
-- To stop alerts: delete from vault.secrets where name = 'alert_email';
--
-- The email holds the reference, what was asked for and the country, not the customer's name or email: those stay
-- in Supabase (Table Editor), so Resend never sees them. An alert can never block or slow down a request: it is
-- queued by pg_net and sent in the background, and any error is ignored.

create extension if not exists pg_net with schema extensions;

create or replace function public.alert_new_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_key text; v_to text; v_subject text; v_text text; v_recent int;
  d jsonb := to_jsonb(new);
  x jsonb := coalesce(d -> 'details', '{}'::jsonb);
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  select decrypted_secret into v_to  from vault.decrypted_secrets where name = 'alert_email';
  if v_key is null or v_to is null then return new; end if;

  -- A burst (a bot, or a bug) sends at most 20 alerts an hour per table; the rows are still saved.
  execute format('select count(*) from public.%I where created_at > now() - interval ''1 hour''', tg_table_name) into v_recent;
  if v_recent > 20 then return new; end if;

  if tg_table_name = 'requests' then
    v_subject := format('New %s %s: %s', case d->>'kind' when 'order' then 'order' else 'sourcing request' end, d->>'ref', d->>'robot');
    v_text := concat_ws(E'\n',
      format('%s, %s.', case d->>'kind' when 'order' then 'Order for a listed robot' else 'Request to source a model' end, d->>'ref'),
      format('Robot: %s', d->>'robot'),
      format('Payment: %s', case d->>'payment' when 'monthly' then 'monthly' else 'in full' end),
      format('Country: %s', d->>'country'));
  else
    v_subject := format('New lead (%s): %s', case d->>'kind' when 'sell' then 'robot to sell' when 'notify' then 'tell me when ready' else 'can''t find it' end,
      coalesce(nullif(concat_ws(' ', x->>'make', x->>'model'), ''), x->>'listing', 'no model given'));
    v_text := concat_ws(E'\n',
      case d->>'kind' when 'sell' then format('Someone wants to sell: %s %s, %s, reference %s.', x->>'make', x->>'model', coalesce(x->>'location', 'location not given'), x->>'ref')
                     when 'notify' then format('Someone wants to know when %s is ready to buy.', coalesce(x->>'listing', x->>'model', 'a robot'))
                     else format('Someone is looking for: %s.', coalesce(x->>'model', 'no model given')) end,
      case when x ? 'budget' then format('Budget: %s', x->>'budget') end,
      case when x ? 'country' then format('Country: %s', x->>'country') end);
  end if;
  v_text := v_text || E'\n\nName and email are in Supabase: Table Editor, ' || tg_table_name || E'.\nhttps://supabase.com/dashboard';

  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := jsonb_build_object('from', 'Assay alerts <onboarding@resend.dev>', 'to', jsonb_build_array(v_to),
      'subject', left(v_subject, 150), 'text', v_text));
  return new;
exception when others then
  return new;   -- never lose a request because an alert failed
end $$;
revoke all on function public.alert_new_row() from public, anon, authenticated;

drop trigger if exists alert_new_request on public.requests;
create trigger alert_new_request after insert on public.requests for each row execute function public.alert_new_row();
drop trigger if exists alert_new_lead on public.leads;
create trigger alert_new_lead after insert on public.leads for each row execute function public.alert_new_row();
