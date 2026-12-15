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


## Authoritative factory data extension

The next operations layer extends the same versioned `site.operations` profile.

### Material availability and WIP

- Material snapshots contain SKU, description, unit, on-hand, allocated, reorder point, location and snapshot date.
- Available stock is calculated as on-hand less allocated. Snapshot date is retained so stale stock is visible.
- BOM demand is calculated for open production orders and nets off recorded good and scrap output.
- Missing stock snapshots and BOM/stock unit mismatches are reported as unknown, not silently treated as zero.
- WIP records are tracked separately by order, operation, work centre, quantity, unit and as-of date. WIP is not counted as usable raw material.

### Schedule variance and work-centre capacity

- Planned schedule quantities and dates are compared with actual execution records by order and work centre.
- If more than one operation for an order shares a work centre, actuals are attributed only when an operation is supplied; ambiguous records are not copied across multiple steps.
- Capacity uses user-entered rated units/hour, available hours/day and availability percentage.
- Overlapping schedule dates count shared work-centre calendar capacity once. A load above 100% is a planning constraint warning, not a production forecast.
- This is aggregate rough-cut capacity, not finite-capacity scheduling or a sequencing optimizer.

### CSV import and reconciliation

The first import interface accepts a CSV file or pasted CSV text. It previews rows before import, validates required columns and values, detects previously imported external IDs for the same source/type, and records an import batch plus row-level provenance (source system, file name, external ID, row number and import time). Records remain in the profile and require the user to save a new version.

Supported CSV shapes:

- **Orders:** `external_id,order_name,product,quantity,unit,status`
- **Execution:** `external_id,order_name,date,shift,work_centre,good_quantity,scrap_quantity,run_hours,downtime_minutes` (optional `operation` and `downtime_reason`)
- **Materials:** `external_id,sku,name,unit,on_hand,allocated,reorder_point,as_of` (optional `location`)
- **WIP:** `external_id,order_name,operation,work_centre,quantity,unit,as_of`

Imported actuals and WIP are linked to orders by exact order name. Unmatched records are retained with an explicit unmatched status and source provenance; they are not silently discarded. Importing the matching order later triggers another reconciliation pass. External IDs are deduplicated within the same source system and record type.

### Data authority and integration boundary

The source hierarchy is explicit:

1. **Manual record** — user-entered, attributed to the operator/workspace version.
2. **Imported snapshot or transaction** — source system, export/file and row provenance retained.
3. **Connected equipment event** — future phase; must retain device identity, protocol/adapter, event timestamp, ingestion timestamp, quality/status and mapping to the factory asset and production order.

This release does not connect to ERP/MES APIs, subscribe to MQTT/OPC UA, ingest robot telemetry or claim live inventory. CSV is a controlled import path for exports from those systems. No machine data is fabricated or inferred.

### Next integration sequence

1. Establish canonical material, work-centre, order and asset identifiers with a pilot customer.
2. Validate CSV imports against real ERP/MES exports and define customer-specific field mappings.
3. Add idempotent server-side ingestion, durable import jobs, access controls and audit logs before scheduled integrations.
4. Add OPC UA/MQTT/robot adapters through the existing edge architecture, initially read-only.
5. Link telemetry events to production execution only when timestamps, asset identity, order context and event quality are reliable.
