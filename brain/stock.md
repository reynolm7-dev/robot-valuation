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
- Halberd drafts, a person approves (`askApproval`), orders outside Halberd, writes down what came and checks it.
- Buying has its own rules: [[buying]].

- **Promised to orders** (`monitor_reservations`, `monitor/reserve.mjs`): free is in stock less what promises still hold. Only the database can promise,
  with the item's row locked: a page's own sum is for showing. Free can go below 0, as use is recorded and never refused.
- **On hold** ([[quality]]): held stock is still counted and never free. What is left of a batch is not known, so all that came of it counts as held, up to
  what is in stock. A promise already made stays, and the page lists its order. A delivery's `batch` is on its `receipt` and its `received` move.

## Traps

- Parts belong to Flow; Stock reads the material in each. In a demo both get the same examples ([[demo-examples]]).
- In SQL, `now()` is when the transaction began, not now: a promise that waited for a lock would look older than a use made meanwhile, and too much would
  be free. Promises use `clock_timestamp()`. A test that saves and uses in one `do` block trips on the same thing: give each its own.
