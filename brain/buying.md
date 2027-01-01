# Buying: suppliers, quotes, goods in

Rules `monitor/buying.mjs`, `monitor/goods-in.mjs`; the same in `supabase/buying.sql` (`buying-same.mjs` presses both). Pages: `buying-page.js`,
loaded when opened; saving: `buying-rules.js`. Check: `tools/checks/pages/buying.cjs`. See [[stock]], [[roles]].

- Nothing is stock before its check. A `received` move is made only by `monitor_goods` (or `goodsIn` in a demo): a direct save is refused. Never add
  another way in.
- Goods waiting or set aside are neither in stock nor still to come: use `stillToCome(p)`, never `qty - received`.
- What the database keeps may differ from what was sent (who said yes, versions): `records.js` keeps the kept body (`asKept`), not the sent one.
- On time is judged by `promised`, the first day the supplier gave, so moving the day doesn't hide a late order.
- Quotes (`offer`) are kept from technicians and viewers by `monitor_list_records`: a page says who sees them, never that there are none.
- A supplier's figures are counts. No score, no ranking.
- An item needs a supplier who is approved before its request can have a yes, in tests and demos too.

## Traps

- A test database without `buying.sql` takes `received` moves directly; one with it needs the `halberd.goods` setting (`real-db.cjs`, long lists).
- The plan from the database has `reservations`, not `promises`: a pretend one with the wrong name breaks only the item page.
- `.st-off` belongs to the map. A new class in `.st-*` may already mean something: search `app.css` first.
