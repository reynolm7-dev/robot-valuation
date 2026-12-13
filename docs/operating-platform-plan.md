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
2. [x] Overview: operational problems first (alerts and next steps above the secondary metrics).
3. [x] Tasks: a live queue (ID, assigned robot, priority, status, progress, duration), a timeline and a failure
   breakdown. Allocation as a suggested plan only.
4. [x] Production scheduling: orders against capacity, a suggested schedule by line and shift, robot output linked
   to finished output, finished parts kept apart from cycles.
5. [x] Fleet: robots, production machines and other equipment told apart; searchable table with utilisation bars.
6. [x] Map: interactive floor map with live status, routes, zones, and an info panel on selection.
7. [x] Maintenance: timeline, health ranking, sensor trends and a work-order table.
8. [x] Financials: actual spend, estimated savings and projected payback kept apart, with a waterfall.
9. [x] Intelligence: insight cards with finding, evidence, impact and next step.
10. [x] Analytics: ranked horizontal bars and trend lines with a period selector and target line.
11. [x] Safety: incident list and timeline, trend, and a compliance checklist.
12. [x] Docs, brain note, Linear; deploy and check live after each step.

## Follow-up: Analytics merged into Intelligence (13 December 2026)

Analytics repeated the Overview's figures and had tabs that were already rail sections, while Intelligence answered
the same question ("why?") on a page of its own. They are now one section: Intelligence.

13. [x] Intelligence shows findings, predictions and the question box first, then "The numbers behind it": one filter
    row (kind of robot, 7, 14 or 28 days) for the trend, OEE ranked by robot, its parts and uptime by day. Where the
    time went and downtime by cause stay on the last 7 days and say so.
14. [x] `#/analytics` redirects to `#/intelligence`. The tabs are Insights, Scorecard, Periods, Explore, Reports and
    Live view; Fleet and Money left, since the rail has them.
15. [x] The rail is grouped: Monitor (Overview, Map, Fleet, Safety), Manage (Tasks, Production, Maintenance),
    Understand (Intelligence), Money (Financials), then Settings.
