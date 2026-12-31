# Quality

`#/quality` (`site/app/quality-page.js`), rules in `monitor/quality.mjs`, demo examples in `monitor/quality-demo.mjs`.
Kinds it owns: `inspection`, `hold`, `certificate`, `inspection-plan`, `measure`. CSV files are read by `parts.mjs`.

## Rules it follows
- A pass rate always says checked of made. Under 20 checked it gives counts, never a percentage.
- `good` includes parts that came good after rework (`mended`); `rework` is what still waits.
- A link between a reading and rejects is a likely cause to look at, never proof.
- Drift: a straight line through the last 10 measurements (at least 6) reaches a limit within the plan's parts ahead
  (100 unless changed) and moves more than the measurements scatter. Measurements are taken to be `every` parts apart.
- A certificate warns from one calendar month before its date.
- An open hold stops work: only a stop can be reported at an order's steps, the order can't be marked sent, and held stock is not free. It locks no
  machine. The rules are `monitor/holds.mjs` and, on a real site, `supabase/holds.sql`: the same words, tried side by side in `supabase/tests/holds-same.mjs`.
- It is about `order:<id>`, `batch:<name>` or `item:<id>` (with an amount, or all of it). A batch stops every order with a check that names it.
  Never compare batch names yourself: use `batchKey`, since a space or a capital makes no other batch. Ask `stopping()` whether an order is held.
- Clearing needs a reason and what shows it. A cleared hold can't change, no hold can be removed, and a check that ties an order to a held batch stays.
- Holds that can't be read are "not known": the work stops, and no page may then say "On hold". `sendBlock()` gives `{ unread: true }`.
- `site/app/holds-ui.js` draws every hold and its forms. Check: `tools/checks/pages/holds.cjs`, which builds a copy that keeps records for the customer's site.
- The batch trace shows only recorded links. A check reaches an order, not a delivery.

## Traps
- Reading a file twice counts its parts twice. Each record keeps a mark of its file (`fileKey`) so the page can say so;
  files that only overlap are not noticed.
- Scrap for an order is the sum of its `inspection` records, not one record.

## Saving
- An edit passes the kept record on whole, with its `rev`; without it the real database refuses the save. The demo
  has no such check, so the browser check reads the `rev` itself.
- Records made from a file have ids that follow from the file, so keeping it again saves only what is missing.
- `records.sql` takes 16,000 bytes a record: reasons are cut to 20, a measurement file is split at 200 readings.
- The parts log has a row a part a cell: count parts, and take the row of the robot's own cell.
- A link to the readings is worked out per order, from that order's parts only.
