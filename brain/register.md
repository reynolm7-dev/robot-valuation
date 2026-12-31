# Register of machines

`#/readers/register`. Reading: `monitor/register.mjs`, which loads at the start of the app, so keep it small (start-up
budget). Changing: `monitor/register-change.mjs`; the same rules in `supabase/register.sql`, held together by
`supabase/tests/register-same.mjs`. Change both. Status and gaps: `docs/platform/27-implementation-ledger.md`.

- Pages and settings are keyed by a machine's `alias` (its first serial number), not its Halberd ID. `placeReadings` puts the alias in
  `robot.serial` as the site loads, so nothing after data.js knows about controllers. `data.raw` is what arrived; `data.aside` waits.
- An empty register means "not started": everything shows as before. `data.register` null means the site can't keep one.
- On only in a build with `HALBERD_REGISTER=1`. A test that imports data.js must set `globalThis.__REGISTER__`.
- A check that needs another build uses `HALBERD_OUT=dist-check-…` (tools/checks/pages/register.cjs), never dist/.
- A page drawn after an await must check `location.hash` again: the person may have left, and a late draw replaces their page.
- rules.sql needs `monitor_robot_at` from jobs.sql: run jobs.sql first.
