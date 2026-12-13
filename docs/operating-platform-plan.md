# Operating platform plan (13 December 2026)

From the review of the command centre. The order is the one asked for: fix the metric consistency first, then task
allocation and production scheduling, then the other pages.

Ground rules that hold for every step:

- Every page reads one calculation for each number. Uptime, utilisation and OEE come from `monitor/scorecard.mjs`
  (`tally`, `fleetTally`, `addTallies`, `headline`) and show the definition text in `HEADLINE`.
- Every page is laid out as Summary (key numbers), then Analysis (the main chart), then Records (the table behind it).
  Rows and chart points link to the robot, task, order or work order behind them.
- Numbers carry their unit and period. Status is a colour with an icon and a word. Comparisons are horizontal bars,
  largest first. Predictions say probability, time frame, evidence and that they are estimates.
- Simulated data says so. Nothing here sends a command to a robot: planning and scheduling suggest, a person decides.
  Any feature that would dispatch work to a robot needs the owner's approval first.

## Checklist

1. [x] One calculation for uptime, utilisation and OEE on every page: planned hours are the shifts on their working
   days; arms and mobile robots and humanoids share the arithmetic; Overview, Analytics, Scorecard, Home, robot pages
   and fleet pages show the same figures and the same definitions. Tests cover it.
2. [ ] Overview: operational problems first (alerts and next steps above the secondary metrics).
3. [x] Tasks: a live queue (ID, assigned robot, priority, status, progress, duration), a timeline and a failure
   breakdown. Allocation as a suggested plan only.
4. [ ] Production scheduling: orders against capacity, a suggested schedule by line and shift, robot output linked
   to finished output, finished parts kept apart from cycles.
5. [ ] Fleet: robots, production machines and other equipment told apart; searchable table with utilisation bars.
6. [ ] Map: interactive floor map with live status, routes, zones, and an info panel on selection.
7. [ ] Maintenance: timeline, health ranking, sensor trends and a work-order table.
8. [ ] Financials: actual spend, estimated savings and projected payback kept apart, with a waterfall.
9. [ ] Intelligence: insight cards with finding, evidence, impact and next step.
10. [ ] Analytics: ranked horizontal bars and trend lines with a period selector and target line.
11. [ ] Safety: incident list and timeline, trend, and a compliance checklist.
12. [ ] Docs, brain note, Linear; deploy and check live after each step.
