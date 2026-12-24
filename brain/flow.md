# Flow

`#/flow`: output forecast and what waits (first view), parts, routes and instructions, and a shift replay. Rules in
`monitor/flow.mjs`, page in `site/app/flow-page.js`, example records in `monitor/demo-parts.mjs`. It also draws the
"Linked to" block on a robot's or machine's Configuration view, and "Route and instructions" on an order's page.

- **Forecast** (not a what-if): made so far plus the planned hours left at the average planned hour of the last 28 days.
  "Likely" is the 10th to 90th percentile of past runs of that many planned hours. Each robot uses its own shifts.
- **Waiting** is only counted where everything from one station goes to the next and nowhere else (from the parts'
  routes, or `settings.line` when there are no parts), and the two counts agreed within 15% over the 14 days before
  the shift. It is "about N, by the counts", never a lower bound: scrap, parts moved by hand and counter error are not
  in it. A station that made nothing gets no hours of work and still needs a person.
- **Long stops.** The unbroken hours up to now in which the next station reported nothing made are kept out of the 14-day
  match and counted from where they began. If it can't be counted (too few days left, or counts that never agreed) the
  stop is still shown and raised. Thresholds: `ENOUGH_HOURS`, `STOP_HOURS`.
- **No reading is never 0.** Gaps are counted and shown. The replay's plan gets copies of the assets without `status`,
  so nothing of today shows on a past hour.
- **Hourly data.** The replay steps by the hour; only stops and alarms have their own times.
- **Records.** `part` (other pages read it; a step may carry `also`, the other stations that can do it) and
  `instruction` (`{ about: 'station:<id>' | 'part:<id>', title, text, link }`, https links only).
- **Trap.** `loadRecords` reads a kind once. A page that reads `part` in a demo must pass `demoParts(data)` as its seed,
  or the examples stay missing until reload. Flow reads its own two kinds again in a demo for this reason.
- **Trap.** `frameSections` turns an `h2` and what follows into a framed section that takes the `h2`'s id. Don't write
  into an element by an `h2`'s id.
