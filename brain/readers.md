# Readers

`#/readers` (site/app/readers-page.js): readings received and gaps, your own limits, gateway and CNC readings, team.
Engine: `monitor/readers.mjs`, `monitor/limits.mjs`. Reader for CNC: `monitor/connectors/mtconnect.mjs` (tests use
`mtconnect-sim.mjs`). Roles: `supabase/team.sql`, tests in `supabase/tests/team.test.sql`.

## Rules
- A gap is a missing reading. Never say the robot was off.
- A real site is judged by the clock (when its data was first shown), so a silent reader's gap grows. The demo by `dataEnd()`.
- Only 42 days of hours and 14 days of events are loaded: say so, and print "Not known" or "No reading", never 0.
- Limits change when a person is told, never a machine. The built-in check stays beside yours. All alerts are dry runs.
- The MTConnect reader sends GET only (`readonly.test.mjs`), and has only met a simulated agent.
- The page shows roles only when `monitor_list_members` returns members, which means team.sql is on that database.

## Traps
- app.js wraps each `h2` and what follows in a `.win` frame and moves the h2's id to it: wrap sections in a `div`, and give
  focus back in a microtask, after the frames are on.
- A record field called `at` is overwritten by the record's saved time (records.js). The routine uses `time`.
- A manager's limit is checked on the amount in the approval record, as the browser sends it. A yes in the settings
  (`findings` answered right or partly, an open repair task) has no amount: `monitor_team_yeses` lets only someone without
  a limit add one. A new kind of approval kept in settings must be added there.
- team.sql: the last-owner, keys-and-links and new-member rules are triggers on `monitor_site_members`; one that fires
  from another trigger skips the role check (`pg_trigger_depth`).
- A file with no readings is not a reading: `lastAt`, usual hours and "all arrived" go by files with a summary.
