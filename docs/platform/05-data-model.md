# 5. Unified data model

One source of operational truth feeds every page. The engine functions in `monitor/` are the only place where a metric
is worked out, and pages call them; nothing is hard-coded on a page.

## Entities

```
Organisation (planned: groups sites; integrators see their customers' sites)
 └─ Site            monitor_sites: id, name, timezone, settings (shifts, costs, lines, areas, place, alert routes)
     ├─ Area        settings.areas: name, kind (work | charging | restricted), x, y, w, h
     ├─ Line        settings.lines: id, last asset, target per hour
     └─ Asset       id (UR serial for arms; the connector's id for others), kind, maker, model, area, line, cost profile
         ├─ Hour record      monitor_uploads (arms: hourly summary); fleet hours (demo): id, from, sched, work, idle,
         │                   charge, fault, maint, done, failed, fails{}, wh, bat[], jointC[]
         ├─ Event            stops and 2-minute windows around them, program changes, alerts
         ├─ Task             (mobile robots, humanoids) at, task, area, seconds, ok, reason
         ├─ Incident         safety stops (protective, emergency), zone breaches when a source gives them
         ├─ Maintenance      service intervals, repairs, work orders (monitor_activity), fixes
         ├─ Production       cycles × parts per cycle; finished parts at a line's last asset; orders (jobs)
         └─ Financial        derived: economics(asset, period, inputs); never stored as a fixed figure
```

## Rules

1. **Identity.** An asset keeps one id everywhere: in its URL, the API, exports and reports. Arms use the robot's
   serial number.
2. **Time.** Every record is timestamped in UTC. Days and shifts are cut in the site's time zone (`shifts.mjs`).
3. **Units.** Durations are stored in minutes or seconds and labelled; energy in Wh, shown as kWh; money in euro; shares
   from 0 to 1, shown as %.
4. **Metric definitions.** `HEADLINE` in `scorecard.mjs` defines uptime, utilisation, OEE and its parts, downtime cost
   and the rest. A metric with no definition there isn't shown.
5. **Provenance.** Each figure carries its basis: measured, calculated, estimated, projected or simulated.
6. **Missing data.** A gap is shown as "n/a" or "No hours yet", never as zero. Days without planned time are left out of
   averages and baselines. While a robot is learning (its first 3 days), it gets no findings, and the page says so.
7. **Data quality.** Each site shows when it was last seen and how many hours it has. An asset silent for 2 hours shows
   as Offline.
8. **Retention.** Hourly summaries are kept for the site's life. The raw high-rate data stays on the factory PC up to a
   disk cap.
9. **Separation.** Row-level security per site (`monitor_site_members`). Organisations will add a level above it.
   Customer data is never used for anything else without written consent.
10. **Real against demo.** Demo sites are generated in the browser and never written to the database. The banner and
    the "Simulated" tags make the difference plain.

## How the data flows

```
Robot  →  connector (agent.mjs: RTDE + Dashboard Server, reads only)  →  outbox  →  Supabase (per site, RLS)
       →  data.js (same shape for real and demo)  →  engine: scorecard · rules · fleetview · costs · economics ·
          anomaly · explain · intel · risk · planner · schedule  →  pages and Ask Halberd
```

## Integrations

| Integration | Status |
|---|---|
| Universal Robots (RTDE, Dashboard Server) | Built, tested on URSim and real captures; first factory install pending |
| OPC UA, MQTT | Planned: the next connector, for machines and other makers |
| Other robot makers' interfaces (FANUC, ABB, KUKA), ROS 2 for mobile robots | Planned |
| REST API out (`docs/api.md`), webhooks, Teams and Slack alerts | Built |
