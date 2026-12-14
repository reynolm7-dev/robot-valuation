# 2. Product specification

Halberd is the operating intelligence platform for industrial automation. The operational pages say **what** is
happening, Intelligence says **why** and **what to do**, and Financials says **what it means in money**. Every page
reads the same data and the same calculations (see [5. Data model](05-data-model.md)).

The rail groups the pages into four layers. These are the names used in the app today:

| Layer | Pages | The user's one job |
|---|---|---|
| Observe | Overview, Map, Fleet, Safety | See the state of the operation at a glance |
| Operate | Tasks, Production, Maintenance | Run and improve the work |
| Understand | Intelligence (with Ask Halberd) | Find out why, and what to do |
| Money | Financials | See the return on the automation |

Every page follows the same layout: Summary (key numbers), then Analysis (the main chart), then Records (the table
behind it). Every number carries its unit, its period and its basis: measured, calculated, estimated or projected.
Status is shown as a colour with an icon and a word. Comparisons use ranked horizontal bars. Simulated data says so.

## Observe

### Overview (dashboard)
- **Purpose:** the condition of the whole operation in ten seconds.
- **Summary:**
  - Robots active of total (online, offline).
  - Utilisation and OEE, as two separate figures.
  - Uptime.
  - Output against target.
  - Act now and Watch counts.
  - Safety stops this week.
  - Cost per unit (estimated).
- **Analysis:** production against target by day; priority issues; what to do next (top insights).
- **Records:** fleet status table. Each row links to the asset.
- **Journey:** each issue links to the asset, then the finding, then Intelligence, then the financial impact.
- **Status:** built. Still to add: an offline count and a safety tile. A comparison across sites waits for the
  organisation level.

### Map (facility view)
- **Purpose:** where things are and how each area is doing.
- **Built:** isometric and flat floor plan, live status, routes, zones, the attention list, areas ranked by
  utilisation, and the floor plan editor (areas and the placement of arms and machines).
- **Next:** a map of the organisation's sites, once sites are grouped into organisations (roadmap stage 6).

### Fleet (asset inventory)
- **Purpose:** every automated asset, with a consistent identity.
- **Kinds:** robot arm and cobot (connected today: Universal Robots); mobile robot and humanoid (support in
  development, demo only); machines (CNC, conveyor, palletiser, welder) from the factory's own data.
- **Asset page:** operational profile and financial profile (see [4. Financials](04-financials-spec.md)), health,
  service, recent work.

### Safety
- **Purpose:** the safety picture that Halberd can see in its own data.
- **Built:** protective and emergency stops, an incident list and timeline, the trend, and checks of the settings.
- **Rule:** Halberd does not replace certified safety systems and never says it does. Near misses and restricted-zone
  breaches are recorded only when a source (a safety controller or a person's log entry) provides them.

## Operate

### Tasks
- **Purpose:** the work queue: active, completed and failed tasks, assigned robot, priority, duration, history.
- **Built** (demo data for mobile robots and humanoids). Allocation is a suggested plan: a person decides.

### Production
- **Purpose:** output, efficiency and losses, and how they compare.
- **Summary:**
  - Finished parts against target.
  - Robot cycles, kept apart from finished parts.
  - Line rate.
  - Open orders.
- **Efficiency:** OEE and its three parts (availability, performance, quality), utilisation, throughput, cycle time,
  takt time (planned time over demand) and idle time.
- **Losses:** downtime by cause, short stops, slow running (performance loss), rejects, bottleneck.
- **Comparisons:** shift against shift, day against day, week against week, line against line. Factory against
  factory comes later, with organisations.
- **Definitions:** every metric shows how it is worked out (`HEADLINE` in `monitor/scorecard.mjs`). Utilisation is
  never mixed with OEE: utilisation is running time over every hour of the clock; OEE is availability × performance ×
  quality over planned time.

### Maintenance
- **Purpose:** asset health and upkeep.
- **Built:**
  - History.
  - Service due by running hours.
  - Fault history.
  - MTBF and MTTR (scorecard).
  - Work orders.
  - Health ranking.
  - Sensor trends.
  - Wear trend.
  - Spare parts forecast.
- **Rule:** predictions are labelled "Estimated", with probability, time frame and evidence. No claimed accuracy until
  outcomes have been measured on real sites.

## Understand: Intelligence
See [3. Intelligence specification](03-intelligence-spec.md).

## Money: Financials
See [4. Financials specification](04-financials-spec.md).

## Dependencies between modules

```
Connector or demo  →  hours and events  →  scorecard (uptime, utilisation, OEE)  →  every page
                                         →  findings (rules, baseline)            →  Overview, Maintenance, Intelligence
                                         →  costs (typical or own)                →  Financials, Ask Halberd, Intelligence
                                         →  anomalies, changes                    →  Intelligence, Ask Halberd
```

Nothing hard-codes a figure. A page that shows a number calls the same engine function as every other page that shows
it.
