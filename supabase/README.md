# Backend: accounts and data (Supabase)

The website is static (GitHub Pages now, Cloudflare Pages later). Sign-in and data live in **Supabase**, a hosted
Postgres database with built-in sign-in. The free plan covers Assay's early stage: 50,000 monthly users, 500 MB database.

Until it's set up, the site works without accounts: checkout and the request forms open an email to `contactEmail`.

## What's stored

| Table | What | Who can see it |
|---|---|---|
| `profiles` | Name, company, country, role (buyer, seller or lender) | The user, and Assay staff |
| `saved_robots` | Robots a user saved | The user |
| `requests` | Checkout orders and "source this model" requests | The user who sent it (if signed in), and staff. Guests can send but never read back |
| `leads` | "Can't find it?", "Tell me when ready", "Sell with us" | Staff |
| `listings` | Robots for sale (optional; the site uses `site/assets/listings.js` while this is empty) | Everyone sees published ones; staff edit |

## Security

- **Passwords** are hashed (bcrypt) by Supabase Auth. Assay never sees or stores them.
- **In transit:** HTTPS everywhere (GitHub Pages and Supabase).
- **At rest:** Supabase encrypts the database and its backups (AES-256).
- **Access:** row-level security on every table (`schema.sql`). The website only holds the public *publishable* key
  (`sb_publishable_...`, called the *anon* key on older projects), which can do nothing the rules don't allow.
  **Never put the secret key (`sb_secret_...`, or `service_role` on older projects) in the website or the repository.**
- **Staff** are accounts with `profiles.is_staff = true`, set by you in the dashboard. Users can't set it themselves.
- The rules are tested on a real Postgres: `bash supabase/tests/run.sh` (needs Postgres 15+ installed locally).

## Set it up (about 15 minutes, free)

1. Create a free account at supabase.com, then **New project**:
   - Name: `assay`
   - Region: **Central EU (Frankfurt)** or **West EU (Ireland)**, so data stays in the EU as the privacy notice says
   - Save the database password in a password manager
   - Keep the **Data API** on, and leave Postgres row-level security as it is (`schema.sql` turns it on per table)
2. **SQL Editor → New query**: paste all of `supabase/schema.sql` and press **Run**. It's safe to run again after changes.
   For robot monitoring, then do the same with `supabase/monitor.sql` (see `monitor/README.md`).
3. **Authentication → Sign In / Providers → Email**: keep **Confirm email** on. Set the minimum password length to **10**.
4. **Authentication → URL Configuration**:
   - Site URL: `https://reynolm7-dev.github.io/robot-valuation/` (later, your own domain)
   - Redirect URLs: add `https://reynolm7-dev.github.io/robot-valuation/**` and `http://localhost:3000/**`
5. **Project Settings → API Keys**: copy the **Project URL** and the **publishable** key (`sb_publishable_...`; on an
   older project, the legacy **anon** key) into `site/assets/config.js`:
   ```js
   window.ASSAY_CONFIG = { supabaseUrl: "https://xxxx.supabase.co", supabaseAnonKey: "sb_publishable_..." };
   ```
   Both are public by design. Commit and push: the site switches accounts on automatically.
6. Create your own account on the site, then in **Table Editor → profiles** tick `is_staff` on your row.

## Day to day

- **New requests:** Table Editor → `requests` (newest first). Change `status` as an order moves:
  `new → confirmed → quoted → financing → sold` (or `closed`). The buyer sees the status in their account.
- **Leads:** Table Editor → `leads`.
- **Email alerts:** `alerts.sql` emails you a short note for every new request and lead, through Resend's free plan.
  Setup is at the top of that file. The email has the reference and the robot, not the customer's name or email.

## Before real sales

- Turn on **CAPTCHA** (Authentication → Attack Protection: Cloudflare Turnstile is free) to stop bot sign-ups.
- Set up custom SMTP for sign-in emails (the built-in sender is rate-limited), for example with Resend or Postmark.
- Sign Supabase's Data Processing Agreement (dashboard → Legal documents) and keep it with your GDPR records.
