# Monitoring: every feature and how to build it

Written 7 December 2026. The home page's feature list (`site/index.html`, `#features`) shows the same features with
the same status. When a feature changes status, change both.

Status: **In the trial** works today in `monitor/`. **Building now** is promised for the first trials (January to
March 2027). **Planned** is built when trial factories ask for it, in the order they ask.

## In the trial (built)

| Feature | Where it is |
|---|---|
| Joint current against baseline | `monitor/rules.mjs` (`findings`, `LIMITS.currentRise`) |
| Joint temperature | `monitor/rules.mjs` (`LIMITS.temperatureC`) |
| Stop recordings | `monitor/agent.mjs` (event windows, 60 s either side, 5 readings a second) |
| Cycle time | `monitor/rules.mjs` (`scanCycles`) |
| Stops and time producing | `monitor/rules.mjs` (`summarise`) |
| Weekly health report | `monitor/weekly.mjs`, `monitor/report.mjs` |
| Universal Robots, CB3 and e-Series | `monitor/rtde.mjs`, `monitor/dashboard.mjs` |
| Connected or offline | `monitor/outbox.mjs`, `monitor/pull.mjs`, `supabase/monitor.sql` |

## Building now (before or during the first trials)

Ordered by when a trial factory first needs it.

### 1. Email when it needs action (by 4 January)
The hero and the trial offer promise it, so it must work before the first robot is connected.
- **How:** a Postgres function, like `supabase/alerts.sql`, runs when a summary arrives in `monitor_uploads`. It
  compares the hour with the site's baseline using the same limits as `rules.mjs` (port the current, temperature and
  safety-stop checks to SQL, or run `rules.mjs` in a Supabase Edge Function). On a new Act-now finding it emails the
  factory's contact and Assay through Resend, at most once a day per robot and check.
- **Also:** an email to Assay when a site's uploads stop for more than 2 hours (the monitor or the network is down).
- **Needs:** the email alerts working (the troubleshooting paused on 7 Dec), a contact email per site in
  `monitor_sites`.
- **Effort:** 2 to 3 days. **Test:** URSim with a payload change, as in the weekly test.

### 2. Shifts and days compared (January)
- **How:** the hourly summaries already hold cycles, stops and time producing for each hour. Group them by the site's
  shift times (a new `shifts` setting per site, e.g. 06:00, 14:00, 22:00) and by weekday in `weekly.mjs`, and add one
  table to the report: time producing, stops and median cycle per shift.
- **Effort:** 1 day. No new data needed.

### 3. Online view (February)
- **How:** a signed-in page on the site (Supabase Auth; the removed marketplace had working sign-in code in
  `marketplace/site/assets/backend.js`, in git history at commit 3365228). A factory user sees their sites, each robot's latest findings, and every
  weekly report. Reports are rendered from the stored summaries with `report.mjs` in the browser, or stored as HTML
  when made. Row-level security: a user sees only their own sites (`monitor_site_users` table).
- **Effort:** 4 to 6 days. **Needs:** at least one trial factory asking to see more than the email.

### 4. Wear trend (March, after about 4 weeks of data)
- **How:** for each joint, a straight-line fit of the weekly median current while moving (from `mergeSummaries`),
  over 4 to 12 weeks. Report the rise per week and, if rising, the weeks left until the Act-now limit. Show it only
  with at least 4 weeks of data, and say how sure it is (spread of the fit).
- **Effort:** 2 days. **Needs:** 4 or more weeks from a real robot. Calibrate against what the factory says happened.

## Planned (when trial factories ask)

| Feature | How it would work | Rough effort |
|---|---|---|
| Gripper and tool checks | Add the tool's digital inputs and analog input to the RTDE outputs; time each grip from output set to input confirm; flag slow grips and falling vacuum readings. Needs to know which signal is which (a set-up step per robot) | 3 days |
| Availability and speed per line | Group robots into lines in `monitor_sites`; combine time producing and cycle time against a target cycle into one weekly figure per line | 2 days |
| Share with your integrator | A private link per report, expiring after 30 days, plus the stop recordings as a download. The factory chooses who gets it | 2 days |
| A robot's service record | Every week's findings, stops and hours for one robot serial, signed and dated, as a PDF for a buyer, lender or insurer. The first step towards pricing a robot's risk of stopping | 3 days, then lender interviews |
| FANUC | Read through FANUC's own interfaces; options need checking on a real controller (some need paid controller options). Build only once a trial factory has one | 1 to 3 weeks |
| ABB, KUKA | Each has its own interface and options to check. Same rule as FANUC | 1 to 3 weeks each |

## What every feature needs to keep true

- **Read-only.** No feature sends a robot a command. The gripper checks read signals; they never set them.
- **Same limits everywhere.** The email alerts, the weekly report and the online view use one set of limits
  (`LIMITS` in `rules.mjs`), so they never disagree.
- **Tested on URSim first,** then on a real robot. Each feature gets a test in `monitor/*.test.mjs`.
