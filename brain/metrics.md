# Metrics: one calculation everywhere

Uptime, utilisation and OEE come only from `monitor/scorecard.mjs`. Do not work them out anywhere else.

- `tally(robots, { from, to, cfg })` covers the arms. `fleetTally` covers mobile robots and humanoids and returns the same shape. `addTallies` sums tallies for a group, and `headline(x)` turns a tally into the numbers.
- Planned hours are the shifts in Settings, on their working days (`days` on a shift; `plannedAt` in shifts.mjs). With no shifts set, a robot's planned hours are the hours of the week it usually runs (`usualHours` in shifts.mjs), never every hour on the clock.
- A robot's planned and clock hours start at its first recorded hour (`hoursFrom` in scorecard.mjs). Hours before monitoring began are not downtime: on a real site they would otherwise read as days of stoppage.
- Uptime = running / planned hours with a reading. It is the A in OEE.
- Utilisation = running / every clock hour, less planned hours with no reading.
- OEE = uptime × performance × quality.
- Downtime cost = lost planned hours × the site's `eurPerStoppedHour` when set (the factory's own figure wins); otherwise lost parts × `eurPerPart`. Pass both to `headline`.
- A group's number comes from the summed tally. It is never an average of the robots' shares.
- The definition text is `HEADLINE[k].how`. Show that text; don't write your own.
- Pages that use this:
  - app.js: `robotOee` (robot pages, insightsOf) and `scoreSpan` (scorecard and Home, which include the fleet).
  - command.js: `canonFleet`, `groupScore` (Overview), `robotScore` and `utilByDay` (the analysis half of Intelligence, which took over Analytics on 13 Dec 2026).
- The test "the demo factory: the group number is the robots added up" in monitor/scorecard.test.mjs guards this.
- Before 13 Dec 2026 the Overview divided by switched-on time and showed about 91%, while the Scorecard showed about 50%. That mismatch is why this rule exists.

## Real sites, first days

Found by replaying the URSim recording as a new site (13 Dec 2026):
- While Halberd learns a robot's normal, `armRows` in command.js falls back to the raw last 7 days of hours, and `healthOf` returns null. Pages say when findings start with `learnNote(rows)`; never claim "all normal" before the baseline exists.
- A site with no robots gets the `noData(tab, title)` card on every command page instead of empty charts.
- Financial projections append how much data they rest on (`dataDays()`) until a full week exists.
- Any share divided by elapsed hours must guard zero: the "today" period can be zero hours long.
- The day 1 email (`monitor/dayone.mjs`, app `#/dayone`) takes its numbers from `tally`/`headline` over the first full shift; its "surprising" sentence is rule-based and ordered, so add rules there, not in the page.

## The unified model (15 Dec 2026)

`monitor/model.mjs` is the one registry of assets, hours and typed events. Details are in docs/platform/08-foundation.md.
- Build it through `modelOf()` in command.js (cached per `H.state.robots`). Don't build asset rows a new way.
- A line comes from `settings.lineOf[id]`, else the fleet area if it is a `settings.lines` id, else `Main line`. A line's output is counted at its `last` assets only, so parts are not counted twice.
- Model hours are filled from each asset's first record. Planned = 60 when `plannedAt` says the hour is in a shift. Anomalies and "what changed" read `feedHours(model)`; before this, arms used powered minutes as planned time.
- Metric names, units and definitions come from `METRIC_DEFS` in metrics.mjs. Format with `fmtMetric`, and link a figure to `#/definitions` (row id `m-<key>`).
- Lost production is capacity (hours or parts). Never label it revenue unless the factory set a value per hour or per part.
- Demo repairs must point at a robot in the factory being shown: test 1 in model.test.mjs catches events on unknown assets.
- Machines are model assets (`feed: 'machine'`) with fleet-shaped hours and alarm events. Line and site sums leave them out unless `sumsOf(M, { machines: true }, …)`, so the scorecard stays robots only.
- A day's figures must stop at the end of the data: use `{ from: a, to: Math.min(a + DAY, end) }`. Otherwise the hours not yet recorded count as planned and down.
- New charts go in `site/app/charts.js` (`lineChart`, `hbars`, `spark`): each has a legend for two or more series, a tooltip on every point, and a hidden table.

## A day nothing came for is not a day nothing happened

A lost day used to show as 0 parts, 0 stops and 0% uptime, and as ten "unusual" days. What holds now:

- A period with no reading at all from a robot is `null` in `headline()` (scorecard.mjs), `partsRead()` (business.mjs) and `stopDays()` when it is given the hours. `partsBetween()` still returns 0, so use `partsRead()` for anything a person reads.
- `num(null)` prints "n/a". It used to print "0", because `Math.round(null)` is 0.
- Model hours marked `silent` had no reading. Anomalies and the daily rate leave them out; "What changed" gives them a cause of their own, "No readings".
- Inside a longer period, planned hours with no reading are left out of uptime, utilisation, OEE and downtime cost (decided 31 Dec 2026; before that they counted as not running). The tallies in scorecard.mjs take them off, so never subtract them again. `unreadHours` says how many, and `unreadNote()` puts it under the figures on every page that shows them.
- Only planned hours are left out. An hour outside the plan with no reading still counts on the clock as not running, because a cell switched off for the night sends nothing. Leaving those out too would put the demo's utilisation at about 93% instead of 44%.
- A reader that ran and read nothing (`summary: null`) counts as no reading.
- `productionByShift` (shifts.mjs) follows the same rule, for the robot's Production tab and the weekly report.
- The cost of this rule: a robot switched off in planned time may send nothing, and its uptime then looks better than it was. That is why the hours are always shown beside the figure, and why the silent reader stays in the inbox.
- `TRIAL_ONLY=gappy` runs the busy site with gaps on its own.
