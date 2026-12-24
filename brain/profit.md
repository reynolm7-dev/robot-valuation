# Profit (#/profit)

`monitor/profit.mjs` does the sums, `site/app/profit-page.js` draws them. Own records: `cost` (one a month, id
`cost-YYYY-MM`), `agreement` (lease or loan), `case` (a planned robot, and which robot it became).

Rules:
- A robot's cost an hour is `costsOf(rows).per[].perHour`, the Financials figure, times the planned hours each cell was on
  the order (plus hours it ran outside its shifts). An hour two orders share is split. Never work a second rate out here.
- A returned figure for a robot is `robotMoney` since the first reading, the same as Money, "Since Halberd started".
- Order cost = robot time + material (stock moves `used`/`waste` for the order, else the part's recipe times parts made)
  + the month's costs other than materials, shared over the cells' planned hours in a month. Missing ones go in `missing`.
- Price: the part's, else `eurPerPart` from Settings. No price, no profit.
- Lease and loan payments are not added to orders (the robot's hour already spreads its price).
- The setup form writes `money.robots` only when a share changed, so a demo keeps its "made up" note until then.

Traps:
- `loadRecords` holds what it reads, so reading another page's kind (`part`, `item`, `stock-move`) without its seed would
  leave that page with no examples. `shared()` in the page drops what it did not find already held.
- Demo parts, items, months, leases and plans are made by `demoCosting` from the factory's own orders.
