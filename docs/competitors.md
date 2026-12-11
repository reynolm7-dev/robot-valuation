# Competitors and what to build next

Reviewed 11 Dec 2026. Most details come from the vendors' own pages, so treat them as claims. Robotiq's are from
2017 to 2021.

## Who does what

| Competitor | What it has that Halberd didn't |
|---|---|
| Universal Robots (myUR, preventive maintenance) | Basic fleet status and hours; paid remote checks and site visits. No predictive dashboard found. |
| Robotiq Insights (UR only) | Text alerts with the stop type; free tier and paid custom KPIs. |
| OnRobot WebLytics | OEE dashboards you set up yourself; gripper, camera and sensor health; maintenance planning. |
| FANUC ZDT | Health per part: gearbox wear per axis, battery, memory, consumables, alarm history. |
| KUKA iiQoT | Free basic tier for any number of robots; software version tracking; your own alert rules. |
| ABB Connected Services | Email and SMS for critical alarms; program backups; fleet comparison; remote access. |
| Guidewheel | Asks operators on a tablet why a machine stopped; chart of the biggest causes; works next to PLC, MES and ERP. |
| Evocon | Stop reasons on a touchscreen; shop-floor TV; free tier, then about €159 a machine a month. |
| MachineMetrics, Tractian | Alerts that open maintenance work orders (MaintainX); maintenance software; offline phone app. |

Halberd already had status against each robot's normal, stops with causes and a 3D replay, wear, energy, gripper
vacuum, OEE, spare parts, alert emails, the handover sheet and the monthly summary. The line simulation and what-if are
its own.

## What to build, ranked

Ranked by value to a small UR shop on a trial against effort. All read-only, within a few hundred euro a year.

1. Ask why the program stopped: one-tap reasons on a phone at the cell, and a chart of the biggest causes.
2. Alerts that reach phones: Teams, Slack and Google Chat webhooks (free).
3. Act now opens a work order: a webhook, with MaintainX and UpKeep set up through it.
4. Shop-floor TV: one full-screen board per line.
5. Program change log: when the loaded program changed, marked on the charts.
6. Service due by hours: UR's maintenance intervals, and a calendar file.
7. Export: CSV for Excel, and a read-only API for Power BI or Google Sheets.
8. Compare robots side by side.

Not building: remote control (monitoring stays read-only), a dashboard builder, vibration sensors.

## Decluttering

1. Journal and Every week become one Weeks page.
2. The handover sheet and monthly summary sit under Reports.
3. The robot panel shows status, the top finding and Open full record; the tabs stay on the full record.
4. "Why Halberd says so" opens on request.
5. The top row loses Parts, simulated; Latest data becomes a small line.
6. The Line page keeps this week; What if and Plan a new cell move to a Plan page.
7. The OEE table has one note about inspection results instead of a link in every row.
8. Connect folds into Settings.

## Integrations, by value

Phone alerts (Teams, Slack, Google Chat), work orders (MaintainX, UpKeep, Fiix, Limble, any webhook), CSV for Excel and
Google Sheets, a read-only API for Power BI, a calendar file for service due dates. Later: part counts to the ERP, a
UR+ listing as a sales channel.

## Status, 11 December 2026

All eight builds and the eight declutter steps are in the app.

| Build | Where | Notes |
|---|---|---|
| 1. Why the program stopped | Line page, robot panel, `#/why` | One tap an hour at the cell; reasons split the lost time |
| 2. Alerts to Teams, Slack, Google Chat | Settings | Same Act now alerts as the email, at most one a day per check |
| 3. Work orders by webhook | Settings | JSON to any https address; Zapier or Make for MaintainX, UpKeep, Fiix, Limble |
| 4. Shop-floor TV | `#/tv`, link in the top row | Reloads every 5 minutes; keeps the screen awake |
| 5. Program change log | Robot, Production tab; robot panel | Needs monitor 0.2.0, which reads the loaded program each minute |
| 6. Service due by hours | Robot, Wear and parts tab; Reports | Interval and last service date set in Settings; calendar file |
| 7. CSV export and API | Reports, Compare, Settings (API keys); [docs/api.md](api.md) | Keys that read, or read and write Halberd's data |
| 8. Compare robots | `#/compare`, from the Line page | Each against its own normal |

Not built: browser push notifications (they need a signing key and a sender on a server; chat apps reach phones today).
