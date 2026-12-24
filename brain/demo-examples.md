# The demo's example records

`site/app/examples.js` makes the example records of every kind (parts, stock, inspections, costs, people…). `loadRecords` asks it
in a demo only, so a page never brings its own set and it doesn't matter which page is opened first. A new kind goes in `SETS`.

- One set of parts: `monitor/demo-parts.mjs` (way through, material, price). Its material ids are the items of
  `monitor/stock-demo.mjs`, and how much one piece takes is in both. `demo-parts.test.mjs` holds them together: a part sells for more than its
  material, and the prices sit round the factory's value of a part, or Profit and Financials tell two stories.
- `orderRows` (what each order has made and has left) is in `order-rows.js`, because a real site needs it too.
- A real site never gets an example record.
