# Orders (`#/orders`)

`monitor/orderplan.mjs` (sums) and `site/app/orders-page.js`. Orders are `settings.jobs`.

- **One judgement of late.** `orderBook` (schedule.mjs) decides, through `orderPlan()`. A trial (new order, best paying,
  moving a cell) is that same plan run on a changed list: `planWith` swaps `settings.jobs` (and `state.sim.order`) for the
  length of one synchronous call. Never write a second rule, and never `await` inside it.
- **Date to promise:** the first due date that, saved, the plan keeps without making another order late.
- **Measured minutes:** planned shift time from a finished order's start to its last part, over its quantity. Only
  orders with a cell of their own.
- **Moving an order** never changes `qty`. `before` keeps what each earlier cell made; `jobProgress` adds it on.
  `start` is now or later, after anything the new cell is still making (`moveTurn`), and `schedule` makes nothing of a
  moved order before it. While that start is ahead, the order is not sorted with the others (which would let one that
  counts its first part jump it): it goes in front of the first order due later. Orders behind it use the free hours,
  split round it if need be (`row.split`). "Parts ahead" and `need` count only what the plan makes first; `tooLate`
  (starts on or after its date) gets no extra-hours or pace advice. A day the order was due to start is kept in `notBefore` when it is first moved (`start` then
  says the move). "Started" in the queue means made at the cell it is on now, so a moved order waits its turn.
- **Customer links** count in the database (`supabase/jobs.sql`), which knows nothing of `before`: after a move they show
  only the new cell's parts. The move says so first. Fix the SQL with the next database change.
- **Today on a real site** is the clock, not the last reading; a cell with no recent readings is "not known", not stopped.
- **Finished, then sent** are a person's presses (`finished`, `sent` on the job), offered only once the count is reached:
  the plan and Jobs know nothing of them. An open `hold` on `order:<id>` stops "Mark sent".

## Traps
- `loadRecords` keeps what it read in `data.records`, so reading another page's kind without its seed would leave that
  page with no examples. This page reads `part` and `hold` into a copy.
- Overlapping orders at one cell count the same parts, and there are no public holidays: both are said on the page.
