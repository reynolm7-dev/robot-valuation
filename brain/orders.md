# Orders (`#/orders`)

`monitor/orderplan.mjs` (sums) and `site/app/orders-page.js`. Orders are `settings.jobs`.

- **One judgement of late.** `orderBook` (schedule.mjs) decides, through `orderPlan()`. A trial (new order, best paying,
  moving a cell) is that same plan run on another list, `orderPlan({ jobs, first })`, which reads the list it is given and keeps
  nothing. Never write a second rule, and never swap the site's own list for a trial.
- **Date to promise:** the first due date that, saved, the plan keeps without making another order late.
- **Measured minutes:** planned shift time from a finished order's start to its last part, over its quantity. Only
  orders with a cell of their own.
- **Moving an order** never changes `qty`. `before` keeps what each earlier cell made; `jobProgress` adds it on.
  `start` is now or later, after anything the new cell is still making (`moveTurn`), and `schedule` makes nothing of a
  moved order before it. Until its first part is counted the plan is made in passes, and a start that has passed is taken as now: first as if nothing were moved; then each
  moved order, by due date, takes the earliest hours from its start that orders due by the same date don't use (those keep
  the hours they had, or get earlier ones when they are due the same date: a waiting order goes last of its date); then the orders due later share the rest, split round it if need be (`row.split`). Don't go back to a
  sort rule: three were tried, each broke another case. The full rule, with ties and orders without a date, is above
  `schedule`. "Parts ahead" counts what the plan makes first; `need` and `paceNeeded` count from the order's start; `tooLate`
  (starts on or after its date) gets no extra-hours or pace advice. A day the order was due to start is kept in `notBefore`
  when it is first moved (`start` then says the move). "Started" in the queue means made at the cell it is on now, so a moved
  order waits its turn.
- **Known limits:**
  - The count starts a moved order by itself: whatever the cell makes after the start counts for it, whichever part it was.
    From its first counted part "started first" holds, so it goes in front of an unstarted order due sooner, and a date promised to that order can turn late.
  - Of two moved orders due the same day, the one with the earlier start goes first and can make the other later.
  - `qty` stays the whole order after a move; what was made before is in `before`.
  - Two orders counted at one cell at once count the same parts here and on Jobs. Only Profit counts them once (`shareParts`).
  - No public holidays: any shift day is a working day.
  - Extra hours for a late order are whole planned hours, so at a rate that isn't a round number they can be one hour out.
- **Customer links** count in the database (`supabase/jobs.sql`), which knows nothing of `before`: after a move the shared link shows
  only the new cell's parts. The move says so first. Fix the SQL with the next database change.
- **Today on a real site** is the clock, not the last reading; a cell with no recent readings is "not known", not stopped.
- **Finished, then sent** are a person's presses (`finished`, `sent` on the job), offered only once the count is reached:
  the plan and Jobs know nothing of them. An open `hold` on the order, or on a batch any of its checks named, stops "Mark sent" (`holdsOf` in quality.mjs, which Quality uses too). Its checks are added up by Quality's `record`.

- **Plan (`#/orders/plan`)**: what people work to, in versions. `orderPlan()` stays the one that works dates out; `draftPlan` in `monitor/reserve.mjs` turns it
  into the next version, a person releases it, and nothing changes a released one. A step that has begun keeps its cell and start; an order that has moved
  since carries the old step in `was`. The rules are in `supabase/plan.sql` and `monitor/reserve.mjs`: change both, and
  `supabase/tests/plan-same.mjs` says if they differ. Releasing starts no machine; don't word it as if it did.

- **Work (`#/orders/work`)**: `supabase/stepwork.sql` and `monitor/stepwork.mjs` have the same rules (`stepwork-same.mjs`). A report is a total so far, never an amount to add; the newest row at a step
  is where it stands. Never mix it with a cell's own count, and never mark an order finished from it. `monitor/steps.mjs` is another thing: the next step on a card. `data.plan.work` holds the reports.
- **Drawings (`#/orders/drawings`)**: `supabase/drawings.sql` and `monitor/drawing.mjs` have the same rules (`drawing-same.mjs`). Quotes point to one by `revision: { drawing, n }`, and each cost
  line keeps the `drawing` it was worked out for: it counts only if that is the quote's own. No `drawing` key on a line means an older quote, for its own drawing. Plans carry `drawings` for each order.
  `data.drawings === null` means they could not be read. Lock order in SQL: site, quote, drawing. Run `drawings.sql` before `plan.sql` and `quotes.sql`.
- Page checks: after a full-length Playwright picture, scroll once before the next press, or the press can miss on a long phone page.
- **Quotes (`#/orders/quotes`)**: `supabase/quotes.sql` and `monitor/quote.mjs` have the same rules: change both, and `quote-same.mjs` says if they differ. Money there is whole
  cents; Profit's is decimal euro. `cents: null` is not known, so there is no total cost, only "known so far". An order from a quote carries `quote: { id, number, version }` and never its price,
  because every member can read the settings: ask `agreedPrice()` (`monitor/quote.mjs`), after `readPrices()`. Profit uses that and never the part's instead. One that waits for approval reaches the inbox by `needs-quotes.js`, with its version in the id. `data.quotes === null` means they
  could not be read: never treat it as none.

## Traps
- `part`, `hold` and `inspection` are read with `loadRecords`, whose examples (demos only) are shared. Holds and checks are
  read in one call: if either can't be read, nothing can be marked sent.
- **Real dates on the plan:** `monitor/capacity.mjs` lays every step on its station (set-up, shifts, queue, closed days, people trained and
  here, material to come); `site/app/plan-dates.js` feeds it and puts the reasons in words. It is not a second rule for late:
  `orderPlan()`'s finish is its floor, and only Planning shows its date, so the Orders page and the inbox can still give an earlier one.
  Not known is never counted as there: the date then says "at best". No date at all comes with what stops it.
  People name a machine `m:<id>`, steps use the bare id. A closed day is a `closure` record (`asset` empty: the whole site).
