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
- team.sql: saying a finding is real or partly, and a repair task you give yourself (owner is the part of your email before
  the @), are not approvals. Not a problem, leave it, and a repair for someone else or nobody need an owner or manager
  (`monitor_team_closings`, `monitor_team_repairs`); a limited manager gives `eur` on the task. A new kind of approval
  kept in settings must be added there.
- team.sql entries in the activity log go through `monitor_team_log`, which skips the 30 a minute and the role check. A
  triggered change skips the role check too (`pg_trigger_depth`).
- Not hidden: every member, viewers too, reads the webhook addresses in the site settings.
- Silent is over 3 days with planned time missed, or over 7 days whatever the plan.
- A file with no readings is not a reading: `lastAt`, usual hours and "all arrived" go by files with a summary.
