# The job record

- A job's one address is `#/job/<id>[/<tab>]` (`site/app/job-page.js`). Link there; `#/orders/<id>` only forwards.
- Its stage, count and margin are worked out in `monitor/jobrecord.mjs` from other pages' records. Don't store them.
- `planTab()` in `orders-page.js` draws the Planning tab: finish date and moving to another cell live there.
- A cost kind with any gap has no actual: `costRows()` maps each of Profit's "missing" lines to a row by how the line starts, so rewording one in `monitor/profit.mjs` means changing `GAP`.

See [[orders]], [[customers]] and [[next-step]].
