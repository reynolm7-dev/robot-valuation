# Backend: accounts and monitoring data (Supabase)

The website is static (GitHub Pages). Monitoring data and staff sign-in live in **Supabase**, a hosted Postgres
database with built-in sign-in. The free plan covers Assay's early stage: 50,000 monthly users, 500 MB database.

## What's stored

| Table | What | Who can see it |
|---|---|---|
| `profiles` | One per account: name, company, country, role (factory or integrator), and whether it's Assay staff | The user, and staff |
| `monitor_sites` | One per factory site, with a hashed upload token (`monitor.sql`) | Staff |
| `monitor_uploads` | Hourly summaries and stop recordings sent by each site's monitor (`monitor.sql`) | Staff |

| File | What it does |
|---|---|
| `schema.sql` | Profiles, the staff check and account deletion. Run first |
| `monitor.sql` | The monitoring tables and the upload function. Run after `schema.sql` |
| `drop-marketplace.sql` | One-off: removes the old used-robot marketplace tables (dropped 7 Dec 2026) from a project set up before then. Run `schema.sql` again after it |

## Security

- **Passwords** are hashed (bcrypt) by Supabase Auth. Assay never sees or stores them.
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
2. **SQL Editor → New query**: paste all of `supabase/schema.sql` and press **Run**, then the same with
   `supabase/monitor.sql`. Both are safe to run again after changes.
3. **Authentication → Sign In / Providers → Email**: keep **Confirm email** on; minimum password length **10**.
4. Create your own account (Authentication → Users → Add user), then in **Table Editor → profiles** tick `is_staff`.
5. Add a site and connect its monitor: see `monitor/README.md`.

## Email alerts

Robot alerts (STA-64) will send through Resend, with the API key and your address stored in Supabase **Vault**, never
in this repository. Store them once, in the SQL editor:

```sql
select vault.create_secret('re_...your Resend API key...', 'resend_api_key');
select vault.create_secret('you@example.com', 'alert_email');
```

## Before the first paying factory

- Sign Supabase's Data Processing Agreement (dashboard → Legal documents) and keep it with your GDPR records.
- Set up custom SMTP for sign-in emails once factories sign in (the built-in sender is rate-limited).
