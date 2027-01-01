# The demo's example records

`site/app/examples.js` makes the example records of every kind (parts, stock, inspections, costs, people…). `loadRecords` asks it
in a demo only, so a page never brings its own set and it doesn't matter which page is opened first. A new kind goes in `SETS`.

- One set of parts: `monitor/demo-parts.mjs` (way through, material, price). Its material ids are the items of
  `monitor/stock-demo.mjs`, and how much one piece takes is in both. `demo-parts.test.mjs` holds them together: a part sells for more than its
  material, and the prices sit round the factory's value of a part, or Profit and Financials tell two stories.
- `orderRows` (what each order has made and has left) is in `order-rows.js`, because a real site needs it too.
- A real site never gets an example record.

## Showing it to someone

- Every "demo" link on the public pages opens `?demo=1#/overview`, where Cell 3 comes first. The tour (`tour.js`) and
  `offer/demo-script.md` follow that one problem: change them together. `pages/tour.cjs` checks the opening.
- `?demo=1&fresh` starts the demo over in that browser (`freshDemo` in `data.js`). Approving Cell 3 takes it off the list, so a
  second showing needs it. Keep a new kind of kept demo record under `halberd.demo.<kind>.<factory>`, or it won't be cleared.
- The Overview loads the newer areas after 0.3 s on a computer and 4 s on a phone, where `budgets.cjs` measures the start.
