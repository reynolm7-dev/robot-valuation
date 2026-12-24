# Profit (#/profit)

`monitor/profit.mjs` does the sums, `site/app/profit-page.js` draws them. Own records: `cost` (one a month, id
`cost-YYYY-MM`), `agreement` (lease or loan), `case` (a planned robot, and which robot it became).

Rules:
- A robot's cost an hour is `costsOf(rows).per[].perHour`, the Financials figure, times the planned hours each cell was on
  the order (plus hours it ran outside its shifts). An hour two orders share is split. Never work a second rate out here.
- A returned figure for a robot is `robotMoney` from its first reading to Money's end, the site's last reading (`planSpan`).
- Order cost = robot time + material (the part's recipe times parts made; `used` moves replace it for the items they
  name, `waste` moves add) + the month's costs other than materials, shared over the cells' planned hours in a month.
  Missing ones go in `missing`, a blank field of an entered month included.
- Price: the part's, else `eurPerPart` from Settings. No price, no profit, and say there is none to compare with.
- "Add a month" starts at the first month not entered. A field left as drawn changes nothing kept (`monthRecord`).
- Next robot: a full week of readings first, measured to the site's last reading, never to today; one robot under three
  weeks has one case; a robot left out is named. No payback or headline until
  the person types their own quote: an earlier what-if page was hidden for running on guessed numbers.
- Lease and loan payments are not added to orders (the robot's hour already spreads its price).
- The setup form writes `money.robots` only when a share changed, so a demo keeps its "made up" note until then.

Traps:
- A real site holds 42 days of readings. An order that began before them is not costed at all (not costed low); a robot's
  result says the dates it counts from. A robot silent over 3 days is counted to its last reading, and the page says so.
- Orders on one robot at the same time would each count the same parts (`jobProgress`); `shareParts` counts each once, so
  Profit can show fewer parts than Jobs for those orders, and says why. Their hours are split.
- A month's planned cell hours come from the shifts (`monthHours`), not from however many readings there are.
- `loadRecords` holds what it reads, so reading another page's kind (`part`, `item`, `stock-move`) without its seed would
  leave that page with no examples. `shared()` in the page drops what it did not find already held.
- Demo parts, items, months, leases and plans are made by `demoCosting` from the factory's own orders.
