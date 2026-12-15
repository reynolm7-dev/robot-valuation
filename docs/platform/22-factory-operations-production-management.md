# Factory Operations and Production Management

## Purpose

Factory Operations is the first operational record layer after the Factory Workspace's design, procurement, commissioning and launch-readiness workflows. It gives a founder and operations team one place to plan production orders, assign work to work centres, record shift output, track quality checks and hand over unresolved issues.

The first release is a **human-entered, versioned operations workspace**. It is not a machine-control system or a complete manufacturing execution system.

## Workflows

1. **Production orders** — order number/name, product or SKU, quantity, unit, due date, customer/reference, status and notes.
2. **Production schedule** — operation, linked order, work centre, planned start/end, quantity, status and constraints.
3. **Shift production records** — date, shift, order, work centre, good quantity, scrap, run hours, downtime minutes, reason, operator and notes.
4. **Quality checks** — linked order, inspection/test, date, pass/fail/hold/pending result, inspected quantity, defects, disposition and evidence reference.
5. **Shift handover** — outgoing shift, receiving person, summary, issues and next-shift actions.
6. **Operations summary** — open orders, good output, scrap, first-pass yield, run hours, downtime, good units per run hour, quality defect rate and per-order attainment.

## Data and calculations

Records persist at `site.operations` inside the existing versioned Factory Workspace profile and use the authenticated workspace save RPC. They are subject to the same profile revision and access controls as the other factory-planning modules.

- First-pass yield = good units / (good units + scrap units).
- Good units per run hour = good units / recorded run hours.
- Order attainment = recorded good units / order quantity.
- Quality defect rate = recorded defects / inspected quantity.
- Work-centre totals are sums of the entered shift records.

Zero denominators produce an unavailable metric rather than a fabricated value. The engine validates IDs, order references, quantities, units, statuses, calendar dates and quality dispositions.

## Boundaries

- No PLC, robot, CNC, MES or ERP commands are sent. Scheduling is a human planning record, not dispatch.
- No live machine telemetry is assumed. The operator must enter or import verified records in a later phase.
- Metrics are descriptive; they are not validated OEE, statistical process control, certified capacity, or guaranteed output.
- Quality checks do not replace a controlled QMS, inspection plan, traceability regime or statutory records.
- The module does not manage labour rosters, inventory transactions, lot genealogy, electronic batch records, cost accounting or advanced finite-capacity scheduling.

## Next development

1. Import production orders and actuals from ERP/MES/CSV with source and reconciliation status.
2. Link work centres to the planned asset hierarchy and connected equipment registry.
3. Add material availability and WIP tracking only after inventory data has an authoritative source.
4. Add planned-versus-actual schedule variance and bottleneck analysis.
5. Add role-based approvals, audit events and controlled quality workflows before customers rely on it as a system of record.
