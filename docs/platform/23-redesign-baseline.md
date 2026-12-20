# 23. Redesign baseline: what the app is and does before the redesign (20 Dec 2026)

Written before any redesign change, so every later phase can be checked against it. Measured on commit `136254a` with the shop (`?demo=1`) and mixed-fleet (`?demo=mixed`) demos at 1440 px on a local server. Nothing in the app was changed to produce this document.

## Stack and structure

| Part | What it is |
|---|---|
| App | Static single-page app in `site/app/`: hand-written ES modules, no framework, no bundler. Routes are `#/name` hashes handled by one `route()` in `app.js` (38 routes in the Jump list). |
| Engine | `monitor/*.mjs` (about 50 pure modules), copied to `app/engine/` by `tools/build-site.mjs`. Metrics registry (`metrics.mjs`), unified factory model (`model.mjs`: organisation, factory, line, asset), fleet (`fleet.mjs`), agent brief, Ask, work, notes, planner, schedule, risk, money. |
| State | One plain object in `app.js` (`state = { sites, data, site, robots, analyses, shell, quality, machines }`). Pages re-render whole on hash change. No store, no subscriptions, no event bus. Analyses are cached per robot in `state.analyses`. |
| Data | Demo: generated in the browser (`demo-site.mjs`, `fleet.mjs`). Real: Supabase (`api.js`), hourly summaries from the read-only gateway (`monitor/gateway.mjs`, RTDE, OPC UA, MQTT, CSV connectors). |
| Styles | `brand/assay.css` (brand tokens), `app.css` (135 KB, 292 border rules), `iso.css`, `system.css` (design-system tokens and components), `agent.css`. |
| Drawings | Isometric machine and robot drawings from the vendored iso kit (`vendor/iso-kit.js`, `lathe.js`, `tube.js`), `machine-art.js`, `fleet-art.js`, `ur-arm.js`. |
| Libraries | None at runtime beyond the vendored iso kit. Node side: mqtt, node-opcua (gateway), supabase-js and aedes (dev). |
| Security policy | Scripts only from the site's own origin; fonts from Google Fonts; data only from the Supabase project. Any new library must be vendored. |
| Checks | `npm test` (239 tests), `tools/checks/sweep.cjs` (245 page views across demos, widths and themes). |

## Measurements

| Measure | Value |
|---|---|
| JavaScript at start | 1.2 MB raw, 417 KB gzipped, 76 requests, all modules loaded before the first page |
| CSS | 216 KB raw, 45 KB gzipped |
| Fonts | Grenze, Barlow, IBM Plex Mono: about 105 KB |
| Largest contentful paint | 2.1 to 3.1 s (unthrottled, local), Connections 0.5 to 1.3 s |
| Layout shift | 0.002 to 0.008 |
| Route change | about 28 ms |
| Longest pages | Financials 5,189 px and Maintenance 4,516 px (mixed demo) |
| Bordered boxes | Overview 15 to 16, Production 91, Maintenance 72 to 127, Financials 58 to 170 |

## Navigation and headings (keep the names)

Rail of five sections, each with tabbed pages:

- **Agent**: Agent (shift brief, Ask Halberd, investigations), Intelligence
- **Tasks**: Tasks
- **Factory**: Overview, Map, Fleet, Production
- **Records**: Maintenance, Safety, Financials, Reports
- **Settings**: Connections, Routines, Settings

Reachable by link or Jump to: robot, machine and job records, Scorecard, Periods, Explore, Definitions, Timeline, Notes, Shifts, Handover, Weeks, Why, TV board, Month, Trial scorecard, Day one email, Jobs, Parts, Apps, Connect, Account, Factories workspace, System (design system), Line, Robots, Money.

## Functions that must keep working

| Area | Functions |
|---|---|
| Agent | Shift brief from site data; Ask Halberd with answers that cite their data; investigations; factory notes (goals, known problems, decisions with review dates); decided jobs held back with the reason |
| Tasks | Approvals (approve or decline), already known or decided, open, follow-ups, done, task log |
| Factory | Overview figures with "how this is worked out" tooltips; floor plan with map modes and the asset panel beside it; Fleet table of arms, mobile robots, humanoids and machines; Production against target, suggested schedule, orders, records; robot record with five tabs; machine record; replay; line simulation |
| Records | Service due and calendar file, work orders, health ranking, sensor trends, failures and repairs; safety stops and emergency stops; financials with editable estimates, payback, labour saved; weekly reports; scorecard, periods, explore with CSV export; timeline with comments; shift sign-off and handover; monthly summary; trial scorecard |
| Settings | Connections with data quality, permissions and equipment import; routines with dry run; shifts, part value, service interval, robot names; connect a robot; sign-in, account, password |
| Everywhere | Site switcher; four demos (machine shop, packing, welding, mixed fleet) with "simulated" tags; tour; Jump to (`/`); light and dark themes; phone bottom bar; tooltips; customer job links (`shared.html`); TV board |

## Honesty rules already in the product (carry over)

- Simulated data is tagged as simulated. Estimates are tagged as estimates. No invented figures.
- Halberd connects only to Universal Robots arms today; mobile robot and humanoid support is in development. The mixed-fleet demo is simulated and names no makers.
- The first release reads only. The agent suggests; people decide.
- Ask Halberd and the brief are built-in analysis of the site's own data (rules and calculations), not a large language model.

## What the redesign should change (from this audit)

1. Boxes inside boxes: panels, tiles and tables nested. Replace with open layouts and fine separators.
2. Long pages: move detail one click down into records.
3. Everything loads at start: split code by section.
4. Overview shows about ten blocks. Answer three questions instead: what is happening, what needs attention, what can I do.
5. Pages are separate views of shared data with few links between them. Make every asset, task, alert and recommendation open its context.
6. The state is a plain object re-rendered by route. Simulated controls need a store with events so one action updates every module.
