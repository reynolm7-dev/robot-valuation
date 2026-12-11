# Email setup: alerts and sign-in emails

Halberd sends two kinds of email:

- **Alert emails.** The database sends these through Resend when a check reaches Act now (`supabase/alerts.sql`).
- **Sign-in emails.** Supabase Auth sends these: confirm your address, reset your password, and magic links.

Neither works properly for customers yet:

- **Alerts.** Without a verified domain, Resend sends from its test address `onboarding@resend.dev`, which only delivers to the Resend account's own address.
- **Sign-in emails.** Without custom SMTP, Supabase's built-in sender only delivers to members of the project's team, and only a few an hour.

The app checks this with `monitor_email_ready()`. Settings › Alert email shows a note until it returns true.

Budget: a domain costs about €10 to €15 a year. Resend's free plan covered 3,000 emails a month (100 a day) when this was written, and Supabase custom SMTP is free.

## 1. Buy a domain

- Buy it from any registrar, for example Cloudflare, Porkbun or Namecheap.
- Run a name check on "Halberd" before buying: trademarks and company names in Ireland, the UK and the EU. `docs/name-check.md` covers only the old name.
- A subdomain such as `mail.<domain>` keeps alert email separate from the website's reputation.

## 2. Verify it in Resend

1. Add the domain in Resend → Domains, with region EU (Ireland).
2. At the registrar, add the DNS records Resend lists: SPF (TXT), DKIM (TXT) and the MX record for bounces.
3. Wait for Resend to show "Verified". This usually takes minutes, and at most 72 hours.
4. Add a DMARC record too: TXT `_dmarc.<domain>` with the value `v=DMARC1; p=none;`.

## 3. Turn on alert emails

In the Supabase SQL editor, run this once with the real address:

```sql
select vault.create_secret('Halberd alerts <alerts@<your domain>>', 'alert_from');
select public.monitor_email_ready();   -- should now say true
```

## 4. Sign-in emails through Resend (custom SMTP)

1. In Resend → API keys, create a key with "Sending access" restricted to the domain.
2. In the Supabase dashboard, go to Authentication → Emails → SMTP Settings and turn on custom SMTP:
   - Host: `smtp.resend.com`
   - Port: `465`
   - Username: `resend`
   - Password: the new API key. Paste it only into this dashboard field, never into chat, the repo or a ticket.
   - Sender email: `no-reply@<your domain>`
   - Sender name: `Halberd`
3. Supabase then allows 30 auth emails an hour by default. You can raise this under Authentication → Rate Limits.
4. Test it: create an account with an address outside the team and check that the confirmation email arrives.

## 5. Data processing agreements (GDPR)

Customer data passes through Supabase (the database and auth) and Resend (email), so each needs a signed DPA:

- **Supabase.** Go to supabase.com/legal/dpa and choose "Request or view the DPA".
- **Resend.** Use the DPA linked from Resend's legal pages.

Keep the signed copies with the company records, not in this repo.
