# 1. Audit of the existing app (14 December 2026)

This audit covers the app at `site/app/` (`#/overview` and the other hash routes), the engine in `monitor/`, the
database in `supabase/` and the connector in `monitor/agent.mjs`. I read the source code and took a screenshot of
every page of the mixed-fleet demo. The tags below say how far each feature goes:

- **Working**: it runs on real data from a connected robot today.
- **Demo only**: it works, but only on the simulated demo factory, because no real site sends that kind of data yet.
- **Planned**: shown in the app as planned, or not there at all.

## How the app is built

- **Front end.** A static single-page app with no framework and no build step beyond copying files
  (`tools/build-site.mjs`). `app.js` (2,600 lines) holds the shell, routes and older pages. `command.js` (1,150
  lines) holds the command-centre pages: Overview, Map, Fleet, Safety, Tasks, Production, Maintenance, Intelligence
  and Financials. All charts are hand-drawn inline SVG. It has no chart library and no runtime dependencies.
- **Engine.** 40 plain ES modules in `monitor/`, which the build copies into `app/engine/`, so the browser and Node run
  the same code. It covers scorecard, fleet, intel, costs, money, risk, rules, shifts, machines, planner, insights,
  dayone, and more. There are 122 unit tests (`npm test`).
- **Data.** `data.js` returns one shape for a real site and for a demo: `{ settings, hours, events, reports, alerts,
  repairs }`. Real sites come from Supabase (`monitor_sites`, `monitor_uploads`, `monitor_reports`,
  `monitor_alerts`, `monitor_activity`, `monitor_site_members`, `monitor_api_keys`, `monitor_shares`, jobs and
  rules), with row-level security per site. Demos are generated in the browser by `demo-site.mjs`.
- **Connector.** `agent.mjs` runs on a PC next to a Universal Robots arm. It subscribes to RTDE (port 30004) and the
  Dashboard Server (29999), writes hourly summaries and 2-minute windows around each stop, and keeps a per-robot
  baseline from its first days. It is tested on URSim and on real-data captures (walks A, B and C), but not yet in a
  customer's factory (STA-84/85). It only reads today.
- **Checks.** `npm run check:site` runs a browser sweep of every page on desktop and phone in both themes, plus link,
  share-card and accessibility checks.

## Module by module

| Module | What exists | Status | Notes |
|---|---|---|---|
| Overview | Active robots, utilisation, tasks, success rate with sparklines and week-on-week change; OEE, uptime and cost per task line; priority issues (Act now / Watch); fleet status table; production against target; what to do next | Working for arms, demo only for humanoids, mobile robots and orders | Missing: offline count, safety status tile, factory-level comparison |
| Map | Isometric floor plan and flat plan; colour by health, utilisation and other modes; attention list; areas ranked by utilisation; floor plan editor (14 Dec) | Working | Facility-level only. No map of several factories, no geographic view |
| Fleet | Searchable table of robots, machines and other equipment, with utilisation bars; profile pages per robot (arms: 5 tabs; humanoids and mobile robots: profile page) | Working for arms | Asset identity: UR serial for arms; demo IDs for others |
| Safety | Protective and emergency stops, incident list and timeline, trend, checks based only on Halberd's own data | Working for arms | Near misses and restricted-zone breaches need sources Halberd doesn't have yet |
| Tasks | Live queue, timeline, failure breakdown, suggested allocation (suggest only) | Demo only | Real arms report cycles, not tasks |
| Production | Finished parts against target, robot cycles kept apart from finished parts, line rate, open orders, suggested schedule, orders table, production records | Working (parts from settings or CSV); orders demo only | Missing: shift-against-shift comparison on this page (it lives in Scorecard/Periods), takt time, loss breakdown |
| Maintenance | Service due, health ranking, sensor trends, work orders, MTBF/MTTR in the scorecard | Working for arms | Predictive estimates labelled "Estimated" (`risk.mjs`) |
| Intelligence | Insight cards (finding, evidence with basis, impact, next step); predictions with probability and time frame; Ask box with 6 set questions answered from the data; the numbers behind (trend, OEE ranked, OEE parts, where the time went, downtime by cause, uptime by day); tabs: Scorecard, Periods, Explore, Reports, Live view | Working | No statistical anomaly list (observed against expected with a stated method); no "what changed" breakdown; Ask is limited to 6 questions with plain-text answers |
| Financials | Measured (hours, kWh, cycles), estimated (cost, cost per task, labour saved, net saving) and projected (cash a year, payback) figures, each labelled; where the cost goes; labour saved against cost; waterfall; payback curve; cost by robot; typical costs table. The page linked to "Add your own" costs in Settings, but Settings had no form for it (added 14 Dec) | Working (on typical costs) | No per-asset economics (installation, financing, residual value, total cost of ownership, ROI, payback per asset); lost output not priced against the bottleneck or margin; no scenarios or sensitivity; no ROI by line |
| Reports | Weekly report per robot, monthly owner summary, day 1 email, trial page, shift handover | Working | |
| Settings | Shifts, timezone, costs per kind, energy price, € per stopped hour, parts per cycle, alert routes (email, Teams, Slack, webhook), rules, API keys, floor plan | Working | |

## What works well and should stay

1. **One calculation for every figure.** Uptime, utilisation and OEE come from `scorecard.mjs` on every page, with the
   definitions in `HEADLINE`. Utilisation and OEE are already kept apart.
2. **Every figure says what it is**: measured, calculated, estimated or projected (`basis()`). Simulated rows carry a
   "Simulated" tag, and the demo has a banner.
3. **Insights come with evidence.** Each card links to the record behind it. No AI service is used, so the same data
   always gives the same answer.
4. **The page structure** (summary, then analysis, then records), status shown as colour plus icon plus word, and
   ranked horizontal bars.
5. **The design system**: charcoal and brass, Grenze and Barlow, square edges, and pages that pass the sweep on phone
   and desktop.
6. **The connector**, which keeps its raw data on the factory PC and sends summaries.

## Where it is weak

1. **Anomaly detection is threshold-based.** Findings compare each robot with its own first days (the baseline in
   `agent.mjs`) and fixed limits. That is honest and useful, but there is no day-by-day check of each metric against
   its recent history, with a stated method, an expected value and the size of the difference.
2. **No explanations of change.** Nothing answers "what changed against last week, and which robot or cause made up
   the difference".
3. **Ask is shallow.** It matches typed words to 6 questions and answers with one paragraph. Answers don't say which
   parts are fact, calculation, estimate or recommendation, give no period or chart, and can't tell you when the data
   isn't enough.
4. **Financials stop at fleet level.** There is no economic profile per asset, no total cost of ownership, ROI or
   payback per asset, no ranking of the weakest assets with the reasons, and no "what if" scenarios.
5. **Lost production is valued crudely.** `downtimeCost` uses either the factory's € per stopped hour or lost parts ×
   € per part, whichever robot stopped. A stop at a robot that isn't the constraint may cost nothing.
6. **Size of the two page files.** `app.js` and `command.js` are large and mix markup with logic. That is workable
   today, but new features should go into engine modules with tests, and pages should only render.
7. **One site at a time.** Each site is separate. There is no organisation level and no comparison across factories
   (needed for integrators and multi-site manufacturers).

## What is simulated

- **Humanoids, mobile robots, machines, tasks, orders and lines with targets** exist only in the demos (`?demo=mixed`,
  packing, welding, shop). The app says so on every page where they appear.
- **Predictions** (`risk.mjs`) are rule-based starting estimates, labelled "Estimated". No prediction has been checked
  against real outcomes yet, and the app must not claim an accuracy.
- **Costs** are typical list prices until the factory enters its own.

## What to remove or merge

Nothing to remove. Two small merges are worth doing later:

- **Money** (`#/money`, labour saved and parts value) overlaps Financials. Keep it as a sub-view reached from
  Financials, and fold it into the new asset economics once that is in.
- **Scorecard and Periods** both compare periods. Leave them as they are until customers have used them.

## Priorities from this audit

| # | Improvement | Why first | Effort |
|---|---|---|---|
| 1 | Anomaly detection with a stated statistical method | Turns raw history into findings that hold up; the core of Intelligence | Medium |
| 2 | "What changed": week on week, split by robot and by cause | Answers the most common manager question with evidence | Medium |
| 3 | Asset economics: total cost of ownership, ROI, payback per asset, weakest five with reasons, lost output valued at the constraint | Makes Financials a decision tool, not a summary | Medium |
| 4 | Scenarios with sensitivity: more utilisation, less downtime, add a robot | Lets an executive test a decision | Small |
| 5 | Ask Halberd: more questions; answers with typed statements, period, evidence links, a chart, and "not enough data" | Makes the assistant credible without a paid AI | Medium |
| 6 | Organisation level and comparison across sites | Needed for integrators; needs database work | Large (later) |
