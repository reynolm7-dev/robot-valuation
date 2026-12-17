# Testing monitor/ against URSim

- The cloud container has Docker but no daemon running: start it with `dockerd &`, then
  `docker pull universalrobots/ursim_e-series` works through the proxy.
- URSim's Dashboard Server (29999) answers within seconds, but `robotmode` stays empty for about 15 s while
  PolyScope boots. Poll until it says `Robotmode:`, then `power on`, wait, then `brake release`.
- URSim 5.26 accepts every field in `DEFAULT_FIELDS`, including `payload`. Joint temperatures are fixed
  (25.5 down to 23 °C) and cycle times don't drift, so temperature and cycle-time rules are only exercised by the
  synthetic robot in `monitor/rules.test.mjs`.
- `set_payload` in the program changes the simulated joint currents, which makes it the easiest fault to inject.
- At 10 Hz a 5.6 s cycle reads as 5.6 or 5.7 s from sample timing alone; don't treat that jitter as drift.
- `tools/ursim-demo.mjs` sends motion programs on port 30002. It refuses any host but localhost and stays out of `monitor/` (a test fails if control code appears there).
- The agent (`agent.mjs`) maps controller time onto the PC clock once per connection, so summaries line up across
  controller restarts. `rules.mjs` carries the cycle start pose and the samples since the last cycle start between
  hourly chunks (`ref`, `carry`); without them cycles spanning the hour are lost or counted twice.
- End-to-end test without Supabase: local Postgres with `supabase/tests/stub-supabase.sql`, `schema.sql` and
  `monitor.sql`, plus a small HTTP stand-in that runs `monitor_ingest` as the anon role. `supabase/tests/run.sh` runs
  the SQL tests (as `su postgres`).
- Raw gzip files are written asynchronously: tests must wait a moment before counting them.

## One engine, two places (8 Dec)
- The app in `site/app/` imports the monitor's analysis modules, copied by `tools/build-site.mjs` to `dist/app/engine/*.js`. Keep those modules free of load-time Node imports; put `node:` imports inside the CLI block as `await import(...)`. The build fails otherwise.
- `monitor/analyse.mjs` is the single place a robot's week is worked out; `weekly.mjs` only reads files and calls it. Change analysis there, not in the app.
- The demo factory (`monitor/demo-site.mjs`) is time-relative and seeded. `demo-site.test.mjs` pins each robot's story (wear on Cell 2, grip on Cell 1, repeated elbow stops on Cell 3); retune the generator if a rule change breaks it.
- Site checks run the demo app on every tab (`tools/checks/sweep.cjs` section 3). Pages that compute after a paint must give way if the hash changed (`settle()` in `app.js`), or a fast click leaves a null element.
