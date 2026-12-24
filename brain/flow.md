# Flow

`#/flow`: output forecast and what waits (first view), parts, routes and instructions, and a shift replay. Rules in
`monitor/flow.mjs`, page in `site/app/flow-page.js`, example records in `monitor/demo-parts.mjs`. It also draws the
"Linked to" block on a robot's or machine's Configuration view, and "Route and instructions" on an order's page.

- **Forecast** (not a what-if): made so far plus the planned hours left at the average planned hour of the last 28 days.
  "Likely" is the 10th to 90th percentile of past runs of that many planned hours. Each robot uses its own shifts.
- **Waiting** is only counted where everything from one station goes to the next and nowhere else (from the parts'
  routes, or `settings.line` when there are no parts). It is "about N, by the counts", in less out hour by hour. Scrap and
  hand-moved parts are never taken off, and the page says so; a pile that `SCRAP` of the parts passed could explain
  raises no alert. A station that made nothing gets no hours of work and still needs a person.
- **How sure.** The counts are compared over the 14 days before the shift, or from 14 days before the stop the count starts
  at. Stops are left out only where the counts are over 5% apart with them in. "Fairly" needs 5% with nothing left out
  and no reading missing. No count when over 15% apart, under 16 hours, or more hours left out than kept.
- **Never say two stations on an entered route pass different parts.** A slower one, or a buffer, looks the same in the
  counts. Say the paces differ. Only an order from Settings (`line: true`) may be said to maybe not pass the same parts.
- **Off or silent.** No reading outside a station's planned hours is off, so 0 made; inside them it is not known. What the
  second station makes comes off either way (a Saturday of catching up).
- **Stops.** `STOP_HOURS` or more in which the next station made nothing (a stray part doesn't end it) while the one before
  made parts. What it held up is counted until made up, or until the stop is 14 days past; then the row says so, if it still
  owed more than scrap explains. A stop
  that can't be counted is still shown and raised; mostly silent hours are called no reading.
- **No reading is never 0.** Gaps are counted and shown. The replay's plan gets copies of the assets without `status`,
  so nothing of today shows on a past hour.
- **Hourly data.** The replay steps by the hour; only stops and alarms have their own times.
- **Records.** `part` (other pages read it; a step may carry `also`, the other stations that can do it) and
  `instruction` (`{ about: 'station:<id>' | 'part:<id>', title, text, link }`, https links only).
- **Trap.** `loadRecords` reads a kind once. A page that reads `part` in a demo must pass `demoParts(data)` as its seed,
  or the examples stay missing until reload. Flow reads its own two kinds again in a demo for this reason.
- **Trap.** `frameSections` turns an `h2` and what follows into a framed section that takes the `h2`'s id. Don't write
  into an element by an `h2`'s id.
