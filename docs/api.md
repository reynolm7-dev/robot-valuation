# Getting your data out of Halberd

Three ways, from simplest to most flexible. All three are read-only: none of them can change a robot, a program or
your site's data.

## 1. CSV from the app

- **Every hour as CSV** (Reports page, or the Compare robots page): one row per robot per hour, with minutes
  switched on, share of that time producing, cycles, mean cycle time, stops, energy and the loaded program. It opens
  in Excel, or Power BI and Google Sheets can import it.
- **Every stop as CSV** (a robot's Energy and stops tab): each stop, how long until it was producing again, what came
  just before it and the cause you noted.
- **Service dates** (Reports page): a calendar file (.ics) with each robot's next service. It works in Outlook,
  Google Calendar and Apple Calendar.

## 2. Alerts pushed to your systems

In Settings, under "Alerts to chat and work orders", paste a Teams, Slack or Google Chat webhook, a work order
webhook, or both. Act now alerts are posted there as they happen. The JSON format is described in
[supabase/README.md](../supabase/README.md#chat-and-work-orders).

## 3. Read-only API

Halberd's data sits in a Supabase database, and its REST API answers with the same rows the app shows you. Each
request is checked against your account: you only ever see the sites you are a member of.

You need:

- The site's REST address and the publishable key. Both are public and are in `site/app/api.js`
  (`SUPABASE_URL`, `SUPABASE_KEY`).
- An access token for your account. Sign in with your email and password:

```bash
curl -s "$SUPABASE_URL/auth/v1/token?grant_type=password" \
  -H "apikey: $SUPABASE_KEY" -H "Content-Type: application/json" \
  -d '{"email":"you@factory.example","password":"…"}'
```

Keep the `access_token` from the reply. It lasts an hour; the `refresh_token` gets a new one
(`grant_type=refresh_token`).

Then, for example:

```bash
# Your sites
curl -s "$SUPABASE_URL/rest/v1/monitor_sites?select=id,name,settings" \
  -H "apikey: $SUPABASE_KEY" -H "Authorization: Bearer $TOKEN"

# The hourly summaries for one site since 1 December
curl -s "$SUPABASE_URL/rest/v1/monitor_uploads?site_id=eq.$SITE&kind=eq.summary&received_at=gte.2026-12-01&select=body&order=id" \
  -H "apikey: $SUPABASE_KEY" -H "Authorization: Bearer $TOKEN"

# The alerts sent for one site
curl -s "$SUPABASE_URL/rest/v1/monitor_alerts?site_id=eq.$SITE&select=subject,sent_at&order=sent_at.desc" \
  -H "apikey: $SUPABASE_KEY" -H "Authorization: Bearer $TOKEN"
```

Each summary's `body` has `robot` (model, serial), `periodFrom`, `periodTo`, `programs` (the loaded program and when
it changed, from monitor 0.2.0), `findings`, and `summary`: `poweredMinutes`, `productiveShare`, `stops`, `cycles`
(`[start, seconds, mean current per joint…]`), `maxTemperature`, `energyWh` and the gripper readings where there are any.
Results come 1,000 rows at a time; use the `Range` header or `offset` for more.

**Not built yet:** a long-lived read-only key for a server to use without a person's password. Until then, use a
separate Halberd account for the integration and add it to the site.
