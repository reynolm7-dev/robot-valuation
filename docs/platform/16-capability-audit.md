# 16. Capability audit: production-ready against simulated

Audit date: 16 December 2026. Companion to [16-connect-prd.md](16-connect-prd.md).

This audit separates what Halberd can do for a real factory from what only works in the simulated demo. It covers every
capability in the repository that is relevant to Connect and Operate. Each status was checked against the code and its
tests, not against earlier documents. Where an earlier document claims more than the code shows, the difference is listed
in section 4.

Universal Robots and URSim are names of products made by Universal Robots A/S. Halberd has no affiliation with, or
endorsement from, any equipment maker named here.

## 1. How statuses were given

| Status | Meaning | Evidence needed |
|---|---|---|
| Production-ready | Can be relied on by a first customer now | Automated tests that run in CI; does not depend on equipment or customer systems behaving in a way not yet seen; no known gap that blocks a first customer |
| Works but untested in a real factory | The code works against tests, a simulator or Halberd's own accounts, but has not run at a customer site or with a customer's systems | Tests or a recorded simulator run |
| Demo or simulated only | Runs only on data generated in the browser. No path from real equipment exists | Code reading: no real source feeds it |
| Planned | Described in documents; no working code | Absence of code |

Rules applied:
- Anything that reads equipment cannot be Production-ready until it has run in a real factory. No Halberd connector has.
- A status was never raised because a document said so. Claims that could not be reproduced from the repository count
  for nothing.
- "Works" for a calculation means its tests pass. It does not mean its thresholds or assumptions are right for a real
  factory.

### What was run for this audit

- `npm test`: 168 tests, 168 pass, 0 fail (Node, 16 December 2026).
- A two-agent reproduction of the file name collision in section 3, using `Agent` from `monitor/agent.mjs` and the fake
  robot from `monitor/agent.test.mjs`. Both agents produced `summary-20270115T080000Z.json` for the same hour.
- Not run here: the Supabase SQL suite (`supabase/tests/run.sh`) and the browser checks (`tools/checks/run-all.mjs`).
  Both run in `.github/workflows/test.yml` on pull requests; a green run was not checked in this audit. The deploy workflow
  (`.github/workflows/pages.yml`) runs the unit tests and browser checks but not the SQL suite.
- No real robot, CNC machine, factory network or production Supabase project was accessed.

## 2. Capability table

### 2.1 Connect: equipment and gateway

| Capability | What it is | Where it lives | Status | Evidence | Gap to production |
|---|---|---|---|---|---|
| UR RTDE client | Read-only RTDE v2 client: negotiates, subscribes to 20 output fields at 10 Hz, decodes them | `monitor/rtde.mjs` | Works but untested in a real factory | Brain note `brain/monitor-ursim.md`: URSim 5.26 accepts every field. A URSim recording exists locally (`monitor/runs/demo.jsonl`, git-ignored). `monitor/readonly.test.mjs` (17 December 2026): decode test against a stand-in server, and a test that only stream set-up commands are sent; the client refuses any other command (SAF-1 done) | First real robot; a decode test from recorded robot bytes |
| UR Dashboard Server queries | Identity (software, serial, model) and the loaded program once a minute | `monitor/dashboard.mjs` | Works but untested in a real factory | Used against URSim. `monitor/readonly.test.mjs`: control commands refused before connecting (SAF-2 done, 17 December 2026) | Confirm behaviour in local control |
| Gateway agent | All-day monitor: hourly summaries, 2-minute stop windows, raw data with a disk cap, reconnects, baseline and findings | `monitor/agent.mjs` | Works but untested in a real factory | 7 tests in `monitor/agent.test.mjs` with a synthetic robot (summaries add up, stop window, outage, offline mode, raw cap, baseline across restart, program changes). Reconnect loop (`run()`) has no automated test | One process per robot; no heartbeat between hours; Windows untested; no per-device identity. Fixed 17 December 2026: file name collision, stop-window cap (`maxEventFiles`, default 2000), unreadable files set aside |
| Outbox and upload | Disk queue with atomic writes, oldest-first upload, retries with backoff, reject folder, 60-day sent copies | `monitor/outbox.mjs` | Works but untested in a real factory | Outage and offline tests in `agent.test.mjs` against a local HTTP server | No size cap; a persistent non-reject failure blocks the queue; no integrity hash |
| Setup check | Ten-second check of Node, config, Dashboard Server, one second of RTDE, and upload; result shown on the Connect page | `monitor/check.mjs` | Works but untested in a real factory | 4 tests in `monitor/check.test.mjs` with stubbed robot, poster and server time | Not yet run by a factory's IT. Clock check added 17 December 2026 (fails past 2 minutes from Halberd's time) |
| Probe, record and report tools | Developer tools: identity and one second of data; record to JSON Lines; HTML report | `monitor/probe.mjs`, `monitor/record.mjs`, `monitor/report.mjs` | Works but untested in a real factory | Used on URSim; `monitor/sample/simulated-ur5-report.html` | Internal tools; fine as they are |
| Simulator demo | Sends motion programs and Dashboard control commands to URSim on 127.0.0.1 | `tools/ursim-demo.mjs` | Demo or simulated only | Refuses any host but localhost; moved out of `monitor/` on 17 December 2026, and a test fails if control code appears there (SAF-3 done) | None |
| Ingest function and site tokens | `monitor_ingest`: hashed site token, size limit, daily limit, idempotent by file name | `supabase/monitor.sql` | Works but untested in a real factory | `supabase/tests/monitor.test.sql`, run in CI on pull requests | One token per site, not per gateway; no schema check; indexed on received time, not equipment time; no real factory traffic yet |
| Self-serve site creation | A signed-in user adds a site and gets its token once, up to 5 sites | `supabase/sites.sql`, `connectPage` in `site/app/app.js` | Production-ready | `supabase/tests/sites.test.sql`; browser checks | None blocking. Token handling moves to gateway enrolment later |
| Connect page and setup checklist | Steps for the factory PC, `agent.json` download, live checklist (check, started, first summary) polling every 15 s | `connectPage`, `setupLines`, `watchSetup` in `site/app/app.js`; `setupStatus` in `site/app/data.js` | Works but untested in a real factory | Browser sweep covers the page; no real site has completed it | Covers UR only; no per-asset connection routes; text points at Windows steps that are untested |
| Offline mode and pull | Factory sends the outbox by hand; Halberd copies it in | `monitor/pull.mjs` | Works but untested in a real factory | Used on recordings | None blocking |
| Clock handling | Controller time mapped to PC time per connection, re-mapped on drift over 2 s | `run()` in `monitor/agent.mjs` | Works but untested in a real factory | Brain note on URSim's slow clock | PC clock is trusted; no skew check; the mapping is not recorded |
| Gateway versioning | `VERSION` sent in each summary and the start file | `monitor/agent.mjs` | Works but untested in a real factory | Visible in uploads | Connector versions, update path, checksums or signatures |
| Health heartbeat | Hourly summary always written (even with no samples) with reconnects, offline minutes and pending files; a start file | `closeChunk` in `monitor/agent.mjs` | Works but untested in a real factory | Agent tests | 5-minute heartbeat with connection states, disk, clock and certificate data (GW-17) |
| Quiet-site email | Email to Halberd when an active site sends nothing for 2 hours | `monitor_check_quiet` in `supabase/alerts.sql` | Works but untested in a real factory | `supabase/tests/alerts.test.sql` | Goes to Halberd only; 2 hours is slow for a connection state |
| Equipment discovery | Address-targeted probes, OPC UA endpoints, MQTT topic listing | n/a | Planned | None | All of it |
| OPC UA connector | Browse, read, subscribe with certificates | n/a | Planned | No code; no dependency in `package.json` | All of it |
| MQTT connector | Subscriber with topic mapping and TLS | n/a | Planned | No code | All of it |
| Generic CSV readings and states ingestion | Files for equipment with no live interface | n/a | Planned | No code | All of it |
| Equipment list import | CSV of the factory's equipment into the asset registry | n/a | Planned | No code | All of it |
| CNC, conveyor, palletiser and welder data | Hourly states, cycles, alarms and wear signals per machine | `monitor/machines.mjs`, generated by `monitor/demo-site.mjs` | Demo or simulated only | `monitor/machines.test.mjs` tests demo stories. Real sites always load `machines: []` (`loadSite` in `site/app/data.js`). No adapter exists, despite the module's header mentioning one | A real connector (OPC UA first) that writes this hour format |
| Humanoids and mobile robots | Tasks, battery, joint temperatures, faults | `monitor/fleet.mjs`, `monitor/fleetview.mjs` | Demo or simulated only | Module header says so | Support in development. Not part of Connect phase 1 |
| Per-device identity | Gateway enrolment and signed uploads | n/a | Planned | None | All of it |
| Connections page with five states | Live, Simulated, Disconnected, Needs setup, Planned | Mock-up in `docs/platform/15-mock-agent.html` | Planned | Not in the app | All of it |

### 2.2 Connect: data model, quality and access

| Capability | What it is | Where it lives | Status | Evidence | Gap to production |
|---|---|---|---|---|---|
| Unified operational model | Organisation, site, line, assets, hourly records in one shape, typed events | `monitor/model.mjs` | Works but untested in a real factory | 13 tests in `monitor/model.test.mjs`, all on demo factories. Real path covers arms only | Built in the browser per load, not stored; one organisation per site; no cell level |
| Metric registry | 32 metrics with unit, calculation, source, levels and basis | `monitor/metrics.mjs` | Production-ready | Test that every metric has a full definition; Definitions page | Data-quality gates per metric (PRD section 9.3) |
| Hierarchy settings | Areas, lines, line order and positions in site settings, edited in Settings and the floor plan | `monitor_sites.settings`, `settingsPage` in `site/app/app.js` | Works but untested in a real factory | Settings tests in SQL; browser checks | Free-form JSON keys; no building or cell level; no stable ids for areas |
| Persistent asset registry | Asset table with ids, external identities and lifecycle | n/a | Planned | None | All of it. Today an arm's id is its serial |
| Planned factory workspace | Versioned factory profile: identity, product, demand, process steps, assumptions | `monitor/factory-profile.mjs`, `supabase/factory-workspaces.sql`, `site/app/factory-workspace.js` | Production-ready | 11 tests in `monitor/factory-profile.test.mjs`; `supabase/tests/factory-workspaces.test.sql`; `tools/checks/factory-workspace.cjs` | Not linked to a monitoring site; no member management screen; planning only, not engineering |
| Missing data shown honestly | Silent hours filled as silent; "n/a" and "No hours yet"; learning notes before a baseline | `fill` in `monitor/model.mjs`; `learnNote`, `noData` in `site/app/command.js` | Works but untested in a real factory | Model tests; brain note on replaying the URSim recording as a new site | Field-level gaps reach only the gateway's local log |
| Asset status (Working, Idle, Fault, Offline) | Derived from hourly data; Offline after 2 hours of silence | `site/app/command.js` | Works but untested in a real factory | Browser sweep on demo | Based on hourly data, so slow; not the Connect states |
| Stale, out-of-range and duplicate identity rules | Data-quality checks | n/a | Planned | None | All of it |
| Common operating state model | One state set across arms, machines and conveyors | Partial: arm stops in `monitor/rules.mjs`, machine states in `monitor/machines.mjs` | Works but untested in a real factory (arms); Demo or simulated only (machines) | `SAFETY_MODE` and `ROBOT_MODE` maps; machine state tests on demo data | Safety stop, emergency stop, setup and unknown as common states; per-connector mapping versions |
| Event deduplication | Repeated upload of a file is ignored | `unique (site_id, name)` in `supabase/monitor.sql` | Works but untested in a real factory | SQL test | Fixed 17 December 2026: names now carry the robot, so a shared token no longer drops an hour (section 3) |
| Customer API | One RPC with site keys, read and write scopes; write limited to Halberd's own data | `supabase/api.sql`, `docs/api.md` | Works but untested in a real factory | `supabase/tests/api.test.sql` | Not versioned; no external consumer yet; no rate limit per key beyond the 1,000-row cap |
| API key management | Members create, list and revoke keys; hashed; 10 per site | `supabase/api.sql`, Settings | Production-ready | SQL tests | None blocking |
| Site isolation | Row-level security per site, membership, staff role | `supabase/online.sql`, `supabase/schema.sql` | Production-ready | `supabase/tests/rls.test.sql`, `online.test.sql` | Organisation level; no external security review yet |
| Activity log | Settings changes and comments per site | `supabase/activity.sql` | Production-ready | `supabase/tests/activity.test.sql` | Does not cover connections, gateways, keys or exports (SEC-7) |
| CSV exports | Every hour and every stop as CSV; service calendar | `site/app/app.js` | Production-ready | Browser checks; generated from loaded data | Formula-like cells are not escaped |

### 2.3 Operate

| Capability | What it is | Where it lives | Status | Evidence | Gap to production |
|---|---|---|---|---|---|
| Cycle detection and hourly summary | Cycles from the rest pose, carried across hours; currents, stops, share producing | `monitor/rules.mjs` | Works but untested in a real factory | `monitor/rules.test.mjs`, `signals.test.mjs`; URSim runs | Programs with no repeated rest pose show no cycles (README) |
| Findings against a baseline | Cycle time, joint current, temperature, safety stops, grip and vacuum checks against the first 3 days | `findings` in `monitor/rules.mjs`, baseline in `monitor/agent.mjs` | Works but untested in a real factory | Tests with synthetic data; URSim temperatures are fixed, so temperature and drift checks are only tested synthetically | Thresholds in `LIMITS` are starting guesses, not calibrated on real robots |
| Act now alert emails | Email to the factory contact on an Act now finding, at most once a day per robot and check | `supabase/alerts.sql` | Works but untested in a real factory | `supabase/tests/alerts.test.sql` | Delivery to factories needs a verified sending domain (`supabase/README.md`); not yet confirmed |
| Chat and work-order alerts | Posts to Teams, Slack or Google Chat; work orders through a relay that refuses private addresses | `supabase/alerts.sql`, `supabase/rules.sql`, `supabase/functions/hook-relay/` | Works but untested in a real factory | `monitor/hook-address.test.mjs`; `rules.test.sql`; a live relay test noted in `brain/supabase-outbound-requests.md` | No customer system has received one |
| Rules | When this happens, if this holds, then tell people | `monitor/automations.mjs`, `supabase/rules.sql` | Works but untested in a real factory | `automations.test.mjs`, `rules.test.sql` | Real-site use |
| Scorecard: uptime, utilisation, OEE | One calculation for headline figures | `monitor/scorecard.mjs` | Works but untested in a real factory | `scorecard.test.mjs`, including the group-equals-sum test | OEE is shown with quality taken as 100% when no counts exist (`uptime * performance * (q ?? 1)`), labelled; performance falls back to the asset's own quickest quarter. The PRD gates both |
| Anomalies and what changed | Day against the previous 14 working days; week-on-week change split by cause | `monitor/anomaly.mjs`, `monitor/explain.mjs` | Works but untested in a real factory | `anomaly.test.mjs`, `explain.test.mjs` on demo data | Needs weeks of real data to mean anything |
| Asset economics and money | Capital, running costs, labour value, payback | `monitor/economics.mjs`, `monitor/money.mjs`, `monitor/costs.mjs` | Works but untested in a real factory | Unit tests | Typical figures are estimates until a factory enters its own |
| Wear, spares, stops analysis, energy | Trends and forecasts from hourly summaries | `monitor/wear.mjs`, `monitor/stops.mjs`, `monitor/energy.mjs` | Works but untested in a real factory | `wear.test.mjs`; others via `analyse.mjs` | Energy is the arm's own draw from voltage times current, not a meter |
| Weekly report and publishing | Weekly HTML report per robot, published to the site | `monitor/analyse.mjs`, `monitor/weekly.mjs`, `monitor/publish.mjs`, `supabase/online.sql` | Works but untested in a real factory | `weekly.test.mjs`; `online.test.sql` | First real week |
| Report share links | Expiring private link to one report | `supabase/online.sql`, `site/app/shared.js` | Production-ready | `online.test.sql` | None blocking |
| Parts and quality link | Match a parts log and inspection CSV to robot cycles | `monitor/parts.mjs`, `#/parts` | Works but untested in a real factory | `demo-site.test.mjs` on demo files | Processed in the browser and not stored; fixed columns; no factory file tried |
| Order import and job tracking | Open orders from CSV, tracked from the robot's count; customer job links | `jobsFromCsv` in `monitor/business.mjs`, `supabase/jobs.sql` | Works but untested in a real factory | `business.test.mjs`, `jobs.test.sql` | Real order files |
| Shift sign-off | Team's good and scrap counts against the robot's count | `monitor/business.mjs`, `#/shifts` | Works but untested in a real factory | `business.test.mjs` | The only quality source for arms today |
| Ask Halberd and the Agent page | Deterministic answers with typed statements and evidence; no language model | `monitor/ask.mjs`, `site/app/agent.js`, `site/app/agent-page.js` | Works but untested in a real factory | `ask.test.mjs`, `agent-ui.test.mjs`; browser checks | Answers about machines; real data volume |
| Demo factories | Four seeded, time-relative factories with stories | `monitor/demo-site.mjs`, `site/app/data.js` | Demo or simulated only (by design) | `demo-site.test.mjs`, `machines.test.mjs` | Keep labelled; never write to the database |
| Tasks, orders and allocation in the command centre | Task queue and suggested allocation | `site/app/command.js`, `monitor/planner.mjs`, `monitor/schedule.mjs` | Demo or simulated only | Tasks come from the simulated fleet; arms report cycles, not tasks | A real task source |
| Live 3D factory view | 3D simulation of the demo machine shop | `site/app/factory.html`, `tools/factory/` | Demo or simulated only | Shown only for the demo shop | Not a real-data view |

## 3. Headline gaps

1. **No connector has run in a real factory.** The UR connector is the only real one, proven on URSim. Every
   equipment-facing row is therefore at most "Works but untested in a real factory".
2. **A shared site token silently loses data.** Hourly summary names carry only the hour, and the database ignores a
   repeated name per site. Two robots on one token produce the same name each hour, and one robot's hour is dropped while
   both monitors report success. Reproduced on 16 December 2026. Fixed on 17 December 2026: the robot's serial (or its
   address until known) is now in every summary, event and start-status name, with a two-agent test.
3. **CNC and every machine other than a UR arm is demo only.** The hour format exists; no adapter does, and real sites load
   no machine data. OPC UA, MQTT, generic CSV ingestion and the equipment list import are not started.
4. **Control paths are excluded by habit, not enforcement.** Fixed on 17 December 2026: the RTDE client refuses any
   command but stream set-up, the Dashboard helper refuses anything but read commands, the simulator demo moved to
   `tools/`, and `monitor/readonly.test.mjs` proves all three.
5. **Gateway hardening.** Outbox cap for stop windows, unreadable files set aside and the setup check's clock check were
   added on 17 December 2026. Still open: no heartbeat shorter than an hour, one
   process per robot, no per-device identity, and the documented Windows task runs as SYSTEM with highest privileges.
6. **OEE without quality.** OEE is shown with quality taken as 100% when no counts exist. It is labelled, but it breaks
   the rule that OEE needs reliable quality, availability and counts.
7. **No persistent asset registry or data-quality rules.** Assets are rebuilt in the browser from uploads; stale,
   out-of-range and duplicate identity checks do not exist.
8. **Storage.** At the README's estimate of about 1 MB a day per robot, a few robots would fill the free database storage
   within months.

## 4. Where earlier documents claim more than the code shows

| Document | Claim | What the code shows |
|---|---|---|
| [05-data-model.md](05-data-model.md), [01-audit.md](01-audit.md) | UR connector tested on real-data captures (walks A, B and C) | No such captures or tests are in the repository. Only a URSim recording exists, locally and git-ignored. The claim cannot be reproduced here |
| [08-foundation.md](08-foundation.md), limitations | Data comes from "the fleet adapters in development" | No fleet adapter code exists; `monitor/fleet.mjs` is a simulator |
| `monitor/machines.mjs` header | "Each machine's adapter sends one summary an hour" | No machine adapter exists |
| [13-implementation-audit.md](13-implementation-audit.md) | The SQL and RLS suite does not run in CI | It now runs in `test.yml` on pull requests, but not in the deploy workflow `pages.yml` |
| `monitor/rtde.mjs` header | The demo program is `demo-robot.mjs` | Fixed 17 December 2026: the header now names `tools/ursim-demo.mjs` |
| [05-data-model.md](05-data-model.md), integrations | REST API "Built" | Built, as one unversioned RPC with no external consumer yet |

## 5. Counts

| Status | Rows |
|---|---|
| Production-ready | 8 |
| Works but untested in a real factory | 34 |
| Demo or simulated only | 6 |
| Planned | 9 |

The common operating state row counts once, as Works but untested, because its arm half has a real path.

## 6. What moves a row up

- **To Works but untested:** code with tests that pass in CI, or a recorded simulator run kept in the repository or a
  linked issue.
- **To Production-ready:** for equipment-facing rows, at least two weeks in a real factory or an equivalent validated
  environment agreed in writing, with no unexplained data loss and the recovery tests in the PRD section 13.1 passed. For
  service-side rows, CI tests plus no blocking gap.
- Update this table when a status changes, with the evidence and the date.
