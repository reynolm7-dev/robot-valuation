# 8. Phase 1: data foundation

Status: done (15 December 2026). This page holds the plan written before any change, then the results.

## What the code is today

- **Architecture.** The app is static, with no framework. GitHub Pages serves the files in `site/` and `monitor/`.
  - The engine modules in `monitor/*.mjs` are pure functions, copied to `app/engine/` at build time.
  - `site/app/data.js` loads one site, whether a real Supabase site or a demo made in the browser, into `H.state`.
    `command.js` and `app.js` render the pages from it.
- **What already holds together.** Uptime, utilisation and OEE come only from `tally`, `fleetTally` and `headline`
  (`scorecard.mjs`). The demo is one dataset per factory: arm hours and stops (`demo-site.mjs`), mobile-robot and
  humanoid hours and tasks (`fleet.mjs`), and machine hours (`machines.mjs`). A fault in a mobile robot's hour already
  cuts that hour's work and tasks.
- **Gaps found.**
  1. Assets have no single registry. Each page builds its own rows: `armRows`, `fleetRows`, `machineList`.
  2. Arms in the anomaly and "what changed" feed (`assetHours`) count powered-on minutes as planned time, while the
     scorecard counts shift minutes. One robot could show two utilisations.
  3. Faults, maintenance and safety are not events with a type, a source, a unit and a quality flag. MTBF and MTTR are
     not calculated anywhere.
  4. Maintenance spend is only a flat yearly figure per kind. It isn't built from maintenance records.
  5. Metric definitions exist for 5 headline metrics only (`HEADLINE`). The financial ones are in comments.
  6. There are no tests that a line or site figure is the sum of its assets, or that switching factory changes every
     figure.

## Plan

1. **`monitor/metrics.mjs`.** One registry of operational and financial metrics. Each entry has a name, description,
   unit, calculation, source, levels, period and basis. `derive(sums)` turns summed records into the operational
   figures, using `headline` for uptime and OEE so there is still one formula.
2. **`monitor/model.mjs`.** The unified model:
   - `buildModel(site)` gives organisation, site, lines, assets (one id each), normalised hours and typed events
     (fault, maintenance, safety, stop, fix, task).
   - `sumsOf(model, scope, period)` adds raw records for an asset, a line or the site.
   - `factsOf` gives the figures; `historyOf` gives an asset's events; `maintenanceSpend` comes from events.
3. **Wire it in.** Build the model once per state (`modelOf()` in `command.js`). The anomaly and "what changed" feed
   reads model hours, so planned time is shifts everywhere. Each asset page gets an asset profile (identity,
   performance, maintenance, financial, intelligence). A new Definitions page lists the registry.
4. **Tests** (`monitor/model.test.mjs`):
   1. Downtime lowers availability.
   2. Production records add up to line and site totals.
   3. Maintenance events appear in an asset's history.
   4. Maintenance spend equals its events.
   5. Line and site figures come from summed records, not averages.
   6. Each demo factory gives its own assets.
   7. The model agrees with the scorecard for the same period.
5. **Verify, then write it up.** Run the tests, the site checks, the real-data replays and every page at desktop and
   phone width. Then finish this page with the nine required deliverables, a brain note and a Linear issue.

## Results

### 1. The original architecture

Described under "What the code is today" above. In short:
- one static app;
- pure engine modules;
- one loaded site in `H.state`;
- page rows built separately per kind of asset.

### 2. The new data model

`monitor/model.mjs` builds one model per loaded site: `buildModel({ data, robots, site })`. It nests like this.

| Level | What it is | Where it comes from |
|---|---|---|
| Organisation | The owner of the site. One per site for now. | The site record |
| Factory, site | One factory, with its timezone and the end of its data. | The site record and `settings` |
| Line | A named group of assets with a last asset, where output is counted. | `settings.lineOf`, the fleet areas, `settings.lines`. Otherwise `Main line`. |
| Asset | One id per arm, mobile robot, humanoid or machine. It holds the kind, maker, model, area, line, feed and source (connected or simulated). | Arm hours, fleet robots, machines |
| Hours | One normalised row per asset and hour: planned, running, faulted, upkeep and silent minutes, cycles or tasks, and energy. | Arm hours, fleet hours, filled from the first record to the end |
| Task | A fleet task with its start, length and result. | `fleet.tasks` |
| Event | A typed record with a timestamp, asset id, type, source, measurements, units and a quality flag (recorded or estimated). | Stops, program events, fleet faults, upkeep, e-stops, restricted-zone entries, fixes, repairs |

Event types are `fault`, `maintenance`, `safety` and `program`. A failure is an event that has `failure: true`.

The functions every page can use:
- `sumsOf(model, scope, period)` adds raw records for an asset, a line or the site.
- `factsOf` turns those sums into the registry's figures. A line's or site's output is counted at its last assets, so parts are not counted twice along a line.
- `historyOf(model, id, { types, from, to })` gives an asset's events, newest first.
- `maintenanceSpend(model, scope, period, { labour })` gives labour hours times the rate, plus parts, from maintenance events.
- `feedHours(model)` gives hours for the anomaly checks and for "what changed".

### 3. Files created or modified

- **New**
  - `monitor/metrics.mjs`: the metric registry, `derive` and `fmtMetric`.
  - `monitor/model.mjs`: the unified model.
  - `monitor/model.test.mjs`: 10 tests.
  - This page.
- **Modified**
  - `monitor/demo-site.mjs`:
    - the packing factory now has two lines (`lineOf`);
    - the machine shop's gripper repair has labour hours and a parts cost;
    - the demo service record now points at a robot in the factory being shown. Before, the mixed fleet showed a service record for a robot from the machine shop.
  - `site/app/command.js`:
    - `modelOf()` caches the model;
    - the anomaly and "what changed" feed reads model hours;
    - adds `profileHtml(id)`, the asset profile;
    - adds the Definitions page;
    - Ask about an asset opens from its profile.
  - `site/app/app.js`: a Profile tab on each robot page, and Definitions in the analysis tabs.
  - `site/app/app.css`: styles for the profile and the definitions table.
  - `tools/build-site.mjs`: ships `metrics` and `model` to the app engine.
- **Second pass, same day**, which closed the gaps the first pass listed:
  - `monitor/model.mjs`:
    - machines are assets with hours and alarm events;
    - safety events carry a category (emergency, protective, zone, program) and are counted one per occurrence.
  - `monitor/economics.mjs`: an arm's lost time is its planned time not spent running.
  - `monitor/metrics.mjs`: a zero cost shows as €0.
  - `site/app/charts.js` (new): the shared chart module, with `spark`, `hbars` and `lineChart`.
  - `site/app/command.js`:
    - Safety reads model events;
    - Maintenance has a failures and repairs table;
    - robot rows and the daily production series use shift-planned time;
    - the profile has a 28-day history chart, and machines get a profile;
    - day figures stop at the end of the data.
  - `site/app/app.js`: the profile appears on each machine page.

### 4. How each module uses the data

| Module | What it reads |
|---|---|
| Asset profile (robot Profile tab, fleet asset pages, machine pages) | Identity, `factsOf` over 7 days, a 28-day availability and utilisation chart, failures, MTBF, MTTR and maintenance time over 28 days, `maintenanceSpend`, `historyOf`, and this asset's anomalies |
| Safety | The model's safety events: emergency stops, protective stops and zone entries, for every robot |
| Maintenance | The failures and repairs table: `factsOf` and `maintenanceSpend` for every robot and machine over 28 days, with the site total from the same records. Service timing, health and sensor trends are unchanged. |
| Intelligence: anomalies and what changed | `feedHours(model)`. Planned time now comes from shifts for every kind of asset, the same as the scorecard. |
| Overview, Fleet, Production, Scorecard | `tally`, `fleetTally` and `headline` over the same hours. Test 7 proves they give the same figures as the model. Robot rows (scheduled, working and waiting time) and the day-by-day production series take planned time from the model's hours. |
| Financials, and the money card on the profile | `economics.mjs` per asset row. These are the same figures as Financials, with metric names and definitions from the registry. A robot's lost time is planned time not spent running. |
| Tasks, Map, Settings | Unchanged: tasks come from the fleet's task log, the map from areas and lines, and Settings writes the settings the model reads. |
| Definitions | `METRIC_DEFS` |

### 5. Metric definitions

`METRIC_DEFS` in `monitor/metrics.mjs` holds 32 metrics, each with a name, description, unit, calculation, source, levels, period and basis (recorded, derived or estimated). The Definitions page in the app (`#/definitions`) lists them all, and each figure on the asset profile links to its definition.

- **Operational:** availability, utilisation, performance, quality, OEE, runtime, downtime, fault time, maintenance time, failures, MTBF, MTTR, cycle time, throughput, volume, energy, energy per unit, task completion, safety events.
- **Financial:** capex, opex, maintenance cost, energy cost, labour value, cost per hour, cost per cycle, cost per unit, production value, lost production, ROI, payback, TCO.

Where people tend to mix metrics up, the entry says what it is not:
- **Availability** is running time over planned time. It is the A in OEE.
- **Utilisation** is running time over every clock hour.
- **OEE** is availability × performance × quality.
- **Lost production** is lost capacity, in hours or parts. It is not lost revenue: it only becomes money when the factory sets the value of a stopped hour or a part.
- **MTBF** is shown as "at least" a value when there has been no failure in the period.

### 6. Demo data architecture

Each demo factory comes from one generator call, `demoSite({ factory })`, run with a fixed seed. Every page and the model read the same hours and events, so the four factories reconcile on their own.

| Factory | Assets | Lines | Events in the model |
|---|---|---|---|
| Machine shop (`?demo=1`) | 3 arms, 4 machines | Main line | 9 safety, 23 machine alarms, 2 maintenance, 1 program |
| Packing and palletising (`?demo=packing`) | 3 arms, 3 machines | Line A, Line B | 6 safety, 13 machine alarms, 1 maintenance |
| Welding shop (`?demo=welding`) | 3 arms, 3 machines | Main line | 11 safety, 6 machine alarms, 1 maintenance |
| Mixed fleet (`?demo=mixed`) | 3 arms, 8 mobile robots and humanoids, 3 machines | Main line, Assembly 1, Assembly 2 | 32 safety, 98 fault, 2 machine alarms, 49 maintenance |

The data is simulated and every page labels it as simulated. A fault in a fleet robot's hour cuts that hour's running time and tasks. Maintenance minutes become upkeep events, and a recorded repair carries its labour hours and parts cost.

### 7. Tests and results

`monitor/model.test.mjs` has these tests:
1. Downtime lowers availability: adding fault minutes to an asset lowers its availability by exactly that share.
2. Production adds up: asset hours give line output, and line output gives site output.
3. Maintenance events, including the recorded gripper repair, appear in the asset's history, newest first.
4. Maintenance spend equals its events: labour hours × the rate, plus parts.
5. Line and site figures come from added-up records, not from averages of shares.
6. Switching factory changes the assets and lines.
7. History and figures agree. For each asset, the model's availability, utilisation and running hours match the scorecard. The hours fed to the anomaly checks carry the same running time.

It also checks:
- unique asset ids, and that every event points to a known asset;
- MTBF and MTTR;
- that every metric has a full definition;
- machines: running hours, cycles and alarms match their records, quality stays unknown, and they join line and site sums only when asked;
- day-by-day figures add up to the week, and a day cut short by the end of the data counts only to that end.

Results on 15 December 2026, after the second pass:
- `npm test`: 152 tests pass, 0 fail.
- `npm run check:site` passes.
- The real-data replays (the URSim recording, walks A, B and C) pass.
- Every new and changed page was checked in the browser for each factory, at desktop and 390 px wide: no NaN, no sideways scroll and no console errors. In the second pass that covered nine modules × four factories, plus a machine page.

### 8. Limitations

- **Machines in site figures.** Machines are in the model, with hours and alarms. The site's headline uptime and OEE stay robots only, as on the scorecard. The Maintenance site total adds machines.
- **Machine profiles.** A machine has no cost profile yet, and Ask Halberd doesn't answer about machines.
- **Other pages.** Overview, Production and Financials still call the scorecard and `economics.mjs` directly. The figures are the same (test 7), but the code path is not yet one.
- **Labour value.** The value for an arm running 24 hours a day, 5 days a week, at typical prices (about €177,000 a year on the demo's Cell 1) assumes it replaces one person for every hour it runs. It is labelled Estimated until the factory sets its own figures.
- **Charts.** `charts.js` holds the sparkline, the bar lists and the line chart. The older one-off charts (production, safety trend, service timeline, map) still draw their own SVG.
- **Organisation.** There is one organisation per site, with no grouping of sites.
- **Tasks.** The fleet keeps only the last 3 days of tasks.
- **MTTR.** It needs known repair lengths: restarts on arms and fault minutes on fleet robots. Upkeep is not counted as repair.
- **No new integrations.** Data still comes from Universal Robots arms, the fleet adapters in development, and the simulated demo.

### 9. Next phase

1. Move Overview, Production and Financials onto `sumsOf` and `factsOf`. Then remove the separate row builders.
2. Machines in the economics and in Ask Halberd, and a choice to show site figures with or without machines.
3. Move the remaining one-off charts onto `charts.js`, and add a heat strip and a Pareto chart.
4. An organisation level: several sites under one owner, with figures rolled up from sites.
5. Let a factory calibrate people replaced per robot and its labour rate, so labour value stops being typical.
6. A first standard connector, OPC UA or MQTT, feeding the same hours and events, so machines and other robot makers arrive as real data.
