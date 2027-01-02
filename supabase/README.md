# Backend: accounts and monitoring data (Supabase)

The website is static (GitHub Pages). Monitoring data and staff sign-in live in **Supabase**, a hosted Postgres
database with built-in sign-in. The free plan covers Halberd's early stage: 50,000 monthly users, 500 MB database.

## What's stored

| Table | What | Who can see it |
|---|---|---|
| `profiles` | One per account: name, company, country, role (factory or integrator), and whether it's Halberd staff | The user, and staff |\n| `factory_workspaces` | Planned or active factory profile, separate from a connected monitoring site | Workspace members only |\n| `factory_workspace_members` | Owner, editor and viewer access for each factory workspace | Workspace members only |\n| `factory_workspace_revisions` | Immutable versioned profile snapshots | Workspace members only |
| `monitor_sites` | One per factory site, with a hashed upload token (`monitor.sql`) | Staff and the site's members (never the token hash) |
| `monitor_uploads` | Hourly summaries and stop recordings sent by each site's monitor (`monitor.sql`) | Staff and the site's members |
| `monitor_refused` | Files the upload function could not use, each with the reason (`monitor.sql`) | Staff and the site's members (not the file itself) |
| `monitor_alerts` | Every alert email sent, which keeps it to one a day per robot and check (`alerts.sql`) | Staff and the site's members |
| `monitor_site_members` | Which signed-in users belong to which site (`online.sql`) | The user, and staff |
| `monitor_reports` | Weekly reports published to the online view (`online.sql`) | Staff and the site's members |
| `monitor_shares` | Hashes of private report links and when they expire (`online.sql`) | Nobody directly; only through the share functions |
| `monitor_hook_outbox` | Work-order webhooks waiting for the relay, and what happened to each, kept 7 days (`alerts.sql`) | Nobody directly; only the relay, through two functions |
| `monitor_activity` | Who changed what on a site (the last 1,000 changes) and the comments on its robots, jobs and timeline (`activity.sql`) | The site's members, through `monitor_site_activity`; not API keys |
| `monitor_api_keys` | Hashes of API keys, their site, scope (read, or read and write) and last use (`api.sql`) | Nobody directly; members make, list and revoke keys through functions, and keys are used through `halberd_api` |

| File | What it does |
|---|---|
| `schema.sql` | Profiles, the staff check and account deletion. Run first |
| `factory-workspaces.sql` | Planned factory workspaces, member access, versioned profile persistence and save/create RPCs. Run after `schema.sql` and before `monitor.sql` |\n| `monitor.sql` | The monitoring tables and the upload function. Run after `schema.sql` |
| `alerts.sql` | Act now and quiet-site emails (STA-64). Run after `monitor.sql`. Setup and checks are at the top of the file. `monitor_email_ready()` says whether alert emails can reach customers; see `docs/email-setup.md` |
| `online.sql` | The online view and share links (F12, F16). Run after `alerts.sql` |
| `sites.sql` | Self-serve sites (a signed-in user adds a site and gets its upload token once, up to 5 each) and site settings saved from the website. Run after `online.sql` |
| `api.sql` | API keys and `halberd_api`. Run after `sites.sql` |
| `jobs.sql` | Customer job links. Run after `sites.sql` |
| `activity.sql` | The activity log. Run after `sites.sql` |
| `rules.sql` | Sends the chat posts, work orders and emails that a site's rules ask for. Run after `alerts.sql` and `sites.sql` |
| `drawings.sql` | Drawings and their revisions: one is approved at a time, only a draft can be changed. Halberd keeps where the file is, not the file. Run after `records.sql` and before `plan.sql` and `quotes.sql`. |
| `holds.sql` | Quality holds that stop work: only a stop is reported on a held order, it can't be marked sent, held stock is not free, and who cleared a hold comes from their sign-in. Run after the newest `records.sql`, and before `stepwork.sql` and `plan.sql`. Run on the live database on 31 December 2026 |
| `stepwork.sql` | What people report at each step of a released plan: begun, counted, stopped and why, finished. Reports are added, never changed. Run after `records.sql` and `holds.sql` and before `plan.sql`. |
| `plan.sql` | Stock promised to orders, and released plans: the same stock is never promised twice, and a plan is released whole or not at all. Run after `records.sql` and before `team.sql`. |
| `quotes.sql` | Quotes in versions: whole cents, where each cost comes from, approval of one exact version, and an accepted one turned into its order once, with the price left in the quote. Run after `records.sql` and before `team.sql`. `undo-price.sql` puts the price on the order again. Run on the live database on 1 January 2027 |
| `register.sql` | The register of machines: Halberd's own ID for each, and which controller or gateway name was it when. Run after `records.sql` and before `team.sql`, with the newest `jobs.sql` before it and `rules.sql` after |
| `work.sql` | Answers, tasks and repairs in rows of their own, changed one action at a time by the rules of `monitor/acts.mjs`. A page opened before it is told to reload. Run after `records.sql` and before `team.sql`. The site is built for it (`HALBERD_TEAM=0` builds one without). `undo-work.sql` is the way back. Run on the live database on 1 January 2027. |
| `team.sql` | Roles, invites, spending limits, and a site's data exported or deleted by its owner. Run after `records.sql`, `drawings.sql`, `plan.sql`, `quotes.sql` and `register.sql` (it stops if one has not run). Run on the live database on 1 January 2027. The newest part, with the newest `monitor_list_records` in `records.sql`, keeps part prices, monthly costs, leases and robot plans to owners and managers: run on the live database on 1 January 2027, as `who_reads_costs`. `undo-costs.sql` is its way back |
| `customers.sql` | Customers with every spelling of their name, the people to reach at them (never written in the log of changes), and each order as it was sent, kept after the list drops it. Run after `records.sql` and `holds.sql`. `undo-customers.sql` is the way back, and keeps the records. Run on the live database on 1 January 2027 |
| `buying.sql` | Approved suppliers, quotes, order versions, and goods in: what arrives waits for a check, and one function (`monitor_goods`) saves each step whole. Stock goes up only through it or a count. Run after `team.sql` and `quotes.sql`, with the newest `records.sql` and `team.sql` before it. `undo-buying.sql` is the way back, and keeps the records. On the live database since 1 January 2027 |
| `running.sql` | Instructions for a step, in revisions, and signed shift handovers. Run after `holds.sql` and before `stepwork.sql`; the newest `stepwork.sql` and `team.sql` go with it. `undo-running.sql` is the way back, and keeps the records. On the live database since 2 January 2027 |
| `money.sql` | Budgets in versions, and invoice references. An approved budget never changes, and a manager's yes stops at their limit. Run after `team.sql` and `buying.sql`, with the newest `stepwork.sql`, `records.sql` and `team.sql` before it. `undo-money.sql` is the way back, and keeps the records. On the live database since 2 January 2027 |
| `drop-marketplace.sql` | One-off: removes the old used-robot marketplace tables (dropped 7 Dec 2026) from a project set up before then. Run `schema.sql` again after it |

Backing up, restoring, and switching record keeping on for real sites: `docs/platform/31-keeping-records.md`.

## Security

- **Passwords** are hashed (bcrypt) by Supabase Auth. Halberd never sees or stores them.
- **In transit:** HTTPS everywhere. **At rest:** Supabase encrypts the database and its backups (AES-256).
- **Access:** row-level security on every table. A site's monitor holds only the public *publishable* key
  (`sb_publishable_...`, called the *anon* key on older projects) and its own site token, which can only add uploads.
  **Never put the secret key (`sb_secret_...`, or `service_role` on older projects) in the website, the monitor or the
  repository.**
- **Staff** are accounts with `profiles.is_staff = true`, set by you in the dashboard. Users can't set it themselves.
- The rules are tested on a real Postgres: `bash supabase/tests/run.sh` (needs Postgres 15+ installed locally).

## Set it up (about 15 minutes, free)

1. Create a free account at supabase.com, then **New project**: name `assay`, region **West EU (Ireland)** or
   **Central EU (Frankfurt)** so data stays in the EU. Save the database password in a password manager.
2. **SQL Editor → New query**: paste all of `supabase/schema.sql` and press **Run**.\n3. Run `supabase/factory-workspaces.sql` to add planned factory workspaces; then run `supabase/monitor.sql`. Each script is safe to re-run.\n4. **Authentication → Sign In / Providers → Email**: keep **Confirm email** on; minimum password length **10**.
4. Create your own account (Authentication → Users → Add user), then in **Table Editor → profiles** tick `is_staff`.
5. Add a site and connect its monitor: see `monitor/README.md`.

## Email alerts (`alerts.sql`)

- **Act now:** when a site's hourly summary arrives with an Act now finding on a joint's current, a joint's
  temperature or safety stops, the site's `contact_email` gets an email and you get a copy. At most one a day per robot
  and check. The monitor works the findings out on site with `monitor/rules.mjs`, the same rules as the weekly report.
- **Quiet site:** when an active site has sent nothing for 2 hours, you get one email (the factory doesn't).

Switch it on:

1. Store the Resend key and your address in **Vault** (SQL editor), never in this repository:
   ```sql
   select vault.create_secret('re_...your Resend API key...', 'resend_api_key');
   select vault.create_secret('you@example.com', 'alert_email');
   ```
2. **Integrations → Cron**: enable it (it's the `pg_cron` extension). Then run `alerts.sql`.
3. `select public.monitor_test_alert();` then, a few seconds later,
   `select id, status_code, content, error_msg from net._http_response order by id desc limit 5;`
   A 200 means Resend accepted it. If no email arrives, the content column says why.
   To replace the key: `select vault.update_secret(id, 're_...') from vault.secrets where name = 'resend_api_key';`
4. **Before emailing a factory:** verify a domain in Resend, then
   `select vault.create_secret('Halberd alerts <alerts@your-domain>', 'alert_from');`. Until then Resend only delivers
   to your own address. Set each site's contact:
   `update public.monitor_sites set contact_email = 'maintenance@factory.ie' where name = 'cell-3';`

### Chat and work orders

The same Act now alerts can also post to a chat channel and a work order system. A site member pastes the addresses
under Settings, "Alerts to chat and work orders", and they are saved in the site's settings as `hooks: { chat, workorder }`.

- **Chat:** a Slack incoming webhook (`hooks.slack.com`), a Google Chat space webhook (`chat.googleapis.com`) or a
  Microsoft Teams Workflows webhook (`*.webhook.office.com`, `*.logic.azure.com`, `*.powerplatform.com`). Teams gets an
  adaptive card; the others get `{ "text": … }`. People see the alert on their phones through the app they already use.
- **Work order:** any https address that takes JSON: `{ source, event: "act_now", title, description, priority: "high",
  site, robot, serial, checks, hour_from }`. `robot` is what the site calls it; `serial` is what its controller sent. A Zapier, Make or Pipedream hook can turn it into a MaintainX, UpKeep, Fiix or
  Limble work order.
- Only https on port 443 to a public host name: IP addresses in any form, `localhost`, internal suffixes (`.local`,
  `.internal`, `.lan` and the like) and wildcard-DNS services such as `nip.io` are refused, in the app and in the database.
- Work orders are sent by the `hook-relay` Edge Function (`functions/hook-relay`), not by the database. pg_net, which
  the database sends with, follows redirects and can't see where a name resolves. The relay sends only when every
  address the name resolves to is public, never follows a redirect and reads back nothing but the status. The database
  queues each request in `monitor_hook_outbox` (nobody but the relay can read it) and posts its id to the relay, which
  claims it once. To set it up, deploy the function with JWT checks off, then
  `select vault.create_secret('https://<project ref>.supabase.co/functions/v1/hook-relay', 'hook_relay_url');`.
  Without that secret, work orders aren't sent. What happened to each: `select id, url, status, error from public.monitor_hook_outbox order by id desc limit 10;`
- "Send a test" calls `monitor_test_hooks(site)`, for site members only, at most once a minute a site.
  `monitor_send_hooks` can't be called by users.
- An alert counts as sent if the email or any hook went out, so the one-a-day limit still holds.
- Browser push notifications are not built: they need a signing key and a sender on a server. Chat apps cover phones
  for now.

## API keys (`api.sql`)

Run after `sites.sql`. Members make keys under Settings, API keys. A read key reads the site, its hours, stops and
alerts; a read and write key also changes settings, reasons for lost hours and causes of stops. No key can reach a
robot. Every call goes through `halberd_api(key, action, args)`, which anyone may call: it finds the key by its SHA-256
hash and acts only on that key's site. How to call it: [docs/api.md](../docs/api.md).

## Online view (`online.sql`)

Factory users sign up at `app/` on the website, confirm their email, and then you link them to their site:

```sql
insert into public.monitor_site_members (site_id, user_id)
select s.id, u.id from public.monitor_sites s, auth.users u where s.name = 'cell-3' and u.email = 'name@factory.ie';
```

They then see that site's robots, findings, stops (with a 3D replay), alerts and weekly reports, and can share a
report through a private link that expires. Publish each weekly report with `monitor/publish.mjs`. In
**Authentication, URL Configuration**, set the Site URL to the website and add `<site>/app/` to the redirect URLs, so
confirmation and password emails come back to the sign-in page.

## Before the first paying factory

- Sign Supabase's Data Processing Agreement (dashboard → Legal documents) and keep it with your GDPR records.
- Set up custom SMTP for sign-in emails once factories sign in (the built-in sender is rate-limited).

## Customer job links (jobs.sql)

A member can give a customer a private link to one job: `monitor_share_job(site, job_id, days)` returns a token once
(only its SHA-256 is kept in `monitor_job_shares`), the link is `app/shared.html#j=<token>`, and
`monitor_shared_job(token)` returns that job's name, customer, quantity, parts made, due date, expected finish and
status, counted live from the robot's hourly summaries. It never returns robot data or other jobs. Links last 1 to 90
days, at most 20 live a site; `monitor_unshare_job` ends them, and removing the job ends them too. A link's answer is
kept for a minute (`cached` in `monitor_job_shares`), so however often a link is loaded, the robot data is counted at
most once a minute.

Site settings may be up to 64,000 bytes (jobs and shift sign-offs live there).

## Activity log (activity.sql)

Who changed what on a site: jobs, sign-offs, settings, alert addresses and customer links. Shown on Home and in
Settings. `monitor_log_activity(site, what)` adds an entry for a member; the server sets who (the part of their email
before the @) and when, at most 300 a minute a site. `monitor_site_activity(site, limit, subject)` returns the newest
first. No one but staff can change or remove a change, API keys can't read the log, and the last 1,000 changes a site are
kept.

The same table holds comments for the timelines (Timeline on each robot, each job page, and `#/timeline` for the whole
site). An entry can name its record in `subject`: `robot:<serial>`, `job:<id>` or `site`.
`monitor_log_activity(site, what, subject)` notes a change on a record; `monitor_add_comment(site, subject, text)` adds
a comment of up to 500 characters (up to 2000 a site, kept until deleted); `monitor_delete_comment(site, id)` deletes
one, for its author only. `monitor_site_activity` marks the caller's own comments with `mine`. The rest of each
timeline (stops, causes found, jobs started and done, sign-offs, service, alerts) is worked out in the browser from the
records the site already has, by `monitor/timeline.mjs`.

## Rules (rules.sql)

A site's rules live in its settings (`settings.rules`), saved from the app's Rules page (`#/rules`). Each reads
"when this happens, if this holds, then do this". `monitor/automations.mjs` works every rule out in the browser for
the to-dos on Home and the notes on the timeline, and the Rules page tries a rule on the last 30 days before it is saved.

Only a rule that starts "when a check reaches a level" can post to team chat, open a work order or email the site's
contact. Those go out from the database: on each hourly summary, `monitor_rules_on_upload` matches the findings against
each rule's check, level, robots and hours (in the site's time zone), records the send in `monitor_alerts` under the key
`rule|<rule id>|<robot serial>|<local day>`, so each rule goes out at most once a day for each robot, and sends through
`monitor_send_hooks` (chat or work order alone) or `monitor_send_email`. A send that reaches nowhere is not recorded.
A malformed rule is skipped and never stops an upload. Rules never reach a robot.
