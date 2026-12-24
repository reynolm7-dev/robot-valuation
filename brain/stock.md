# Stock and purchasing

`#/stock`, `monitor/stock.mjs` (rules), `monitor/stock-demo.mjs` (examples), `site/app/stock-page.js`. Check:
`tools/checks/pages/stock.cjs`.

- Records: `item`, `stock-move`, `supplier`, `purchase` (one item each). The shapes are at the top of `stock.mjs`.
- The amount in stock is never stored: last `count` plus `received`, less `used` and `waste` since it. A move's `qty` is
  never below 0; `why` gives its direction. Never counted means no amount.
- A move is never changed. A mistake is put right with a new count. `seq` orders two moves saved in the same second.
- The material check takes what each order has left from `orderPlan()` and its dates from the plan's hours (`S.hours`).
  A delivery counts only once the request is marked ordered and has a date that has not passed. An overdue or undated
  one is shown, and the answer is what holds without it.
- A robot part is "coming" only when ordered with a date that has not passed.
- Uncounted or unlisted material is "not known", never "enough" (`coverText`).
- A file may not change a kept item's unit.
- A robot part's forecast is `wear.mjs`'s; its delivery time is the item's `leadDays`, else the settings' `leadTimeWeeks` (which
  the robot report uses), never a typical one. The item is matched to the forecast by name.
- Halberd drafts, a person approves (`askApproval`), orders outside Halberd and marks what came.

## Traps

- Parts belong to Flow. The page reads them and then drops `data.records.part`, so it does not keep a list without Flow's
  examples. While no part has material, the demo uses `demoParts()`, whose item ids (`st-…`) are this area's. Flow's
  example material must name those ids, or the demo's material check finds nothing to match.
