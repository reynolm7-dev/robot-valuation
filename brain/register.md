# Register of machines

`#/readers/register`. Reading: `monitor/register.mjs`, which loads at the start of the app, so keep it small (start-up
budget). Changing: `monitor/register-change.mjs`; the same rules in `supabase/register.sql`, held together by
`supabase/tests/register-same.mjs`. Change both. Status and gaps: `docs/platform/27-implementation-ledger.md`.

- Pages and settings are keyed by a machine's `alias` (its first serial number), not its Halberd ID. `placeReadings` puts the alias in
  `robot.serial` as the site loads, so nothing after data.js knows about controllers. `data.raw` is what arrived; `data.aside` waits.
- An empty register means "not started": everything shows as before. `data.register` null means the site can't keep one.
- Live since 31 December 2026. `HALBERD_REGISTER=0` builds the app without it. A test that imports data.js must set `globalThis.__REGISTER__`.
- A check that needs another build uses `HALBERD_OUT=dist-check-…` (tools/checks/pages/register.cjs), never dist/.
- A page drawn after an await must check `location.hash` again: the person may have left, and a late draw replaces their page.
- The app opens no real site if `monitor_list_machines` fails: any new database needs register.sql before this app.
- The functions on the live database have no comment lines, so compare them with the files after taking those out.
- `monitor_robot_known` (alerts.sql) is the one rule for a robot's name in SQL; `nameOf` in the app is its twin. Change both.
- rules.sql and api.sql need alerts.sql first. The `service_role` key has no table access on the live database except what online.sql, sites.sql and register.sql grant.
