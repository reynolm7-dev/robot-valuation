# Orders (`#/orders`)

`monitor/orderplan.mjs` (sums) and `site/app/orders-page.js`. Orders are `settings.jobs`.

- **One judgement of late.** `orderBook` (schedule.mjs) decides, through `orderPlan()`. A trial (new order, best paying,
  moving a cell) is that same plan run on a changed list: `planWith` swaps `settings.jobs` (and `state.sim.order`) for the
  length of one synchronous call. Never write a second rule, and never `await` inside it.
- **Date to promise:** the first due date that, saved, the plan keeps without making another order late.
- **Measured minutes:** planned shift time from a finished order's start to its last part, over its quantity. Only
  orders with a cell of their own.
- **Moving an order** with parts made: the order becomes what is left, counted at the new cell from now (`moved` records
  the rest), so no part is counted twice.
- **Finished, then sent** are a person's presses (`finished`, `sent` on the job), offered only once the count is reached:
  the plan and Jobs know nothing of them. An open `hold` on `order:<id>` stops "Mark sent".

## Traps
- `loadRecords` keeps what it read in `data.records`, so reading another page's kind without its seed would leave that
  page with no examples. This page reads `part` and `hold` into a copy.
- Overlapping orders at one cell count the same parts, and there are no public holidays: both are said on the page.
