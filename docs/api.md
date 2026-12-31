# Getting your data out of Halberd

Three ways, from simplest to most flexible. None of them can send anything to a robot or change its program: Halberd
only reads the robots. An API key can also write Halberd's own data for the site.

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

## 3. The API, with a key

Make a key in Settings, under API keys. Choose what it can do:

- **Read:** the site, its hourly summaries, its stops and its alerts. For Power BI, a spreadsheet or a dashboard.
- **Read and write:** also writes Halberd's own data for the site: settings, reasons for lost hours and causes of
  stops. For an MES, a maintenance system or Zapier.

No key can send anything to a robot or a machine. Halberd has no way to: the monitor on the factory PC only reads the
robot and sends data out.

The key is shown once. Halberd keeps only a fingerprint of it, so a lost key can't be recovered: revoke it and make
another. A site can have 10 keys. Each one shows when it was last used.

### Calling it

Every call is a POST to one address, with the key, an action and the action's arguments. The publishable key in the
`apikey` header is public; it's in `site/app/api.js` (`SUPABASE_URL`, `SUPABASE_KEY`).

```bash
curl -s "$SUPABASE_URL/rest/v1/rpc/halberd_api" \
  -H "apikey: $SUPABASE_KEY" -H "Content-Type: application/json" \
  -d '{"p_key":"hb_…","p_action":"hours","p_args":{"since":"2026-12-01"}}'
```

| Action | Key | Arguments | Returns |
|---|---|---|---|
| `site` | read | none | Name, settings (without the hook addresses), which hooks are set |
| `hours` | read | `since` (date, default 7 days ago), `after_id`, `limit` (up to 1,000) | `rows` of hourly summaries, each with the `machine` it is from, `next_after_id` to get the next page |
| `stops` | read | `since`, `limit` (up to 200) | `rows` of stops, each with the `machine` it is from, without the raw readings |
| `alerts` | read | `limit` | `rows` of alerts sent, with subject and time |
| `reasons` | read | none | The reasons given for lost hours and the causes noted for stops |
| `patch_settings` | write | `settings`: an object of top-level settings to replace; `null` removes one | `ok` |
| `set_reason` | write | `serial`, `hour_from` (the hour's start, Unix seconds), `reason` (0 to 6, or `null` to clear) | `ok` |
| `set_cause` | write | `stop_id`, `text` (empty to clear) | `ok` |

Reasons: 0 Break, 1 Waiting for parts, 2 Changeover, 3 Fault or jam, 4 Maintenance, 5 No one at the cell, 6 Other.

Settings a key may change: `timezone`, `shifts`, `unattended`, `partsPerCycle`, `targetCycleSeconds`,
`priceEurPerKwh`, `eurPerPart`, `hoursPerWeek`, `spares`, `robots` (names), `line` (order), `service`
(`{ "everyHours": 2000 }`), `serviceLast` (`{ "<serial>": "2026-11-20" }`), `reasons`, `causes`, `hooks`, `jobs` (customer orders: `[{ "id", "name", "customer", "qty", "robot", "start", "due" }]`, at most 30) and `signoffs` (shift sign-offs, at most 60). Anything
else is refused.

`machine` is `{ "id", "name", "serial" }` from the site's register of machines. `id` never changes, and `serial` is the robot's first
controller's, so both stay the same when the robot gets a new controller; `body.robot.serial` is what the controller sent that hour.
`machine` is `null` when nobody has linked that controller to a machine, or the site has no register yet. `set_reason` takes either
serial number.

Each summary's `body` has `robot` (model, serial), `periodFrom`, `periodTo`, `programs` (the loaded program and when
it changed, from monitor 0.2.0), `findings`, and `summary`: `poweredMinutes`, `productiveShare`, `stops`, `cycles`
(`[start, seconds, mean current per joint…]`), `maxTemperature`, `energyWh` and the gripper readings where there are any.

Errors come back as HTTP 4xx with a `message`: an unknown or revoked key, a read key trying to write, an unknown action
or a bad argument.

### With your own sign-in instead

The REST API also answers to a signed-in user, with the same rows the app shows (tables `monitor_sites`,
`monitor_uploads`, `monitor_alerts`). Sign in with `$SUPABASE_URL/auth/v1/token?grant_type=password` and send the
`access_token` as `Authorization: Bearer …`. The token lasts an hour, so keys suit other systems better.
