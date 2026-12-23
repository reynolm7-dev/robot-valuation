# The findings record

A finding is one problem on one robot or machine, kept from the day it was found to the day its repair was checked. The result
of one check (OK, Watch, Act now) is a check result, not a finding.

- `monitor/ledger.mjs` builds the record from the hours, the notes and the repairs; nothing new is stored but the answers
  people give (`settings` lists, saved with `saveLists`). `episodes.mjs` says when a problem opens and closes, `trace.mjs` holds its
  readings, `tracechart.mjs` draws them, `steps.mjs` its five steps.
- The steps stay apart: found, confirmed, approved, done, checked. An approval is never shown as work done, and work done is
  never shown as a repair that held. `checkFix` compares the readings before and after.
- Four amounts stay apart too: estimated, confirmed by the customer, verified, credited to Halberd. They are never added up.
- A repair and its closed task are saved in one step (`recordRepair`), asked for by `repair.js` wherever a task is closed.
- Link with `findingHref('<robot>:<check>')`; it finds the newest problem of that check.
- The free trial promises three findings. `trialCount` counts problems, not flagged hours, and leaves out "Not a problem".
- The demo's own examples are marked `demo` and follow the day (`withExamples` in `demo-site.mjs`), so they never go stale.
