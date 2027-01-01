# Dashboards and reports

`#/dashboards`: your dashboard and measures, the reports to print, and products and lines compared. Code:
`monitor/reports.mjs`, `monitor/measures.mjs`, `site/app/dashboards-page.js`; check `tools/checks/pages/dashboards.cjs`.

- The pilot report (`#/dashboards/pilot`) is written from the hours and the findings record only, so it works on a real
  site with nothing kept and nothing typed. It is linked from the trial scorecard and from Reports.
- A trial is the first 28 days from the first reading. The demo, and a site whose oldest held reading is 38 days old or
  more (the app loads 42), show the last 28 days, say from when they count, and keep older answered findings.
- A real site's "now" is today. No reading is never 0: say there are none. Stop events are held 14 days (40 at most), so
  older stops are reported as not checked for a shared sign.
- After 35 days (the app's `inTrial`; never the demo) the trial wording goes. Older answered findings are listed apart.
- The headline counts days with readings. Findings that ran together on one robot may share a cause, and three are not
  called reached then. A repair that came back did not hold. Losses stop at the window's end.
- An answered finding older than its readings is judged by what is held since, with the same running hours as a live one:
  back to normal, or its repair held. Too little held: it keeps its state, stays open, and `waitsLine()` says why. A
  repair kept as held isn't asked to prove it again (`fromStored`, `repairResult` in ledger.mjs).
- "Did not hold: it came back" is `f.returned` (state `back`), set once in ledger.mjs. Read that; don't work it out again. It has no time limit, on purpose: the same problem months after a repair that held still counts against that repair, which claims too little rather than too much. Stops count only with the same known sign. `f.unsure` (state `unsure`, "Not known if it held") is for the rest: stops with no sign known that come again, and a repair whose next hours have dropped out of the 42 days held with no copy saved of its check. When unsure, claim less. `monitor/repairs-table.test.mjs` walks every case to day 90: add a row there before changing a rule.
- This week's check averages in the days before a repair. An answered or repaired problem that has closed isn't a new
  finding then: it carries `lag`, and the floor and inbox leave it out.
- The site's fault time takes in its machines (`figuresOf` in measures.mjs); a figure that covers a part of the site says so.
- `trial-backend.cjs` has a stage `answered`: two findings older than the 14 days of stops held. A demo finding has none.
- The four worth figures stay apart. Estimated losses of two findings on one robot can overlap, and the report says so.
- Printed pages are standalone HTML shown in a frame: black on white, table heads repeat, rows and findings don't split.
  Small-screen rules in them are `screen and`, or paper gets the phone layout.
- A measure is one total, one operation and another total, from lists (`measures.mjs`). Nothing typed is run. Shares and
  averages can be shown but not worked on; only like totals are subtracted or shared.
- Dashboards and measures are records (`dashboard`, `measure-def`); a real site without the records table doesn't show
  those tabs.
- The weekly note is text to copy. Halberd sends nothing.

## Output by day, on Site's Overview

`site/app/overview-output.js`, check `tools/checks/pages/output.cjs`.

- The 7 day sum must say what the figure at the top of the page says: both are `daily()`'s days that ran. The normal day comes
  from the 14 day call on every span, or the line would move as the span is changed.
- It is one slider, not 28 buttons: one tab stop, arrow keys, and a day's words in `aria-valuetext`. Pointing looks, pressing keeps.
- `.ovout` is left out of `frameSections()`. A new section with its own heading row needs that, or the heading is wrapped and the row stacks.
- The step beside an urgent item (`.nyact`) is only for steps that are a button. One that is a link would repeat what the row opens.
- Its code loads when the section is first on the screen, as start-up code is at its ceiling. A check scrolls to `#ovOut` first.
