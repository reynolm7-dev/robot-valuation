# Factory Operations: authoritative data, material control and reconciliation

## Purpose

This phase extends the manual production workspace with a source-aware data layer. It makes material availability, work in progress, schedule performance and rough-cut work-centre capacity visible while preserving the distinction between user-entered facts, imported records, estimates and unknowns.

## Material availability

- Inventory snapshots record SKU, description, unit, on-hand, allocated, reorder point, location and as-of date.
- Available stock is on-hand less allocated stock.
- BOM demand is calculated for open orders using quantity per product and the BOM scrap allowance, then reduced by recorded good output only. Scrap does not fulfil the good-unit order quantity; the BOM scrap allowance is applied to the remaining good-unit requirement.
- A missing snapshot or a BOM/stock unit mismatch produces an unknown requirement/shortfall, not an assumed zero.
- Snapshot date and location remain visible; the platform does not assume incoming purchase orders are available stock.

## Work in progress

WIP records are linked to an order, operation, work centre, quantity, unit and as-of date. WIP is reported separately from available inventory. Imported WIP can remain explicitly unmatched until its production order is imported or reconciled.

## Planned versus actual

Schedule variance compares planned operation quantities with recorded good plus scrap quantities. It reports quantity variance, percent variance and actual start/finish dates. Matching is operation-level only when the source execution record supplies the operation; otherwise the engine falls back to order and work-centre matching only where that pair uniquely identifies a scheduled operation.

## Work-centre capacity

Users provide rated units/hour, working hours/day and availability percentage. The engine estimates required hours and compares them with the available hours over the union of scheduled calendar days, counting overlapping days once.

This is rough-cut aggregate planning. It does not sequence jobs or model labour, changeovers, tooling, maintenance calendars, shifts, shared resources or finite-capacity constraints.

## ERP / MES / CSV import

Supported CSV datasets:
- `orders`: external_id, order_name, product, quantity, unit, status.
- `execution`: external_id, order_name, date, shift, work_centre, good_quantity, scrap_quantity, run_hours, downtime_minutes; optional operation and downtime_reason.
- `materials`: external_id, sku, name, unit, on_hand, allocated, reorder_point, as_of; optional location.
- `wip`: external_id, order_name, operation, work_centre, quantity, unit, as_of.

The workflow parses CSV, validates required columns and values, detects duplicate external IDs within the source/type namespace, previews accepted and duplicate rows, and requires an explicit import action. Imported records retain source system, file name, external ID, source row number and import timestamp. Import batches retain accepted/duplicate counts and record-level references.

Unmatched execution and WIP records are retained with an unmatched status and can reconcile when an order with the exact same order name is imported. This is deliberately conservative; it is not fuzzy matching or a master-data mapping service.

## Data authority and limitations

- All data persists inside `site.operations` in the versioned Factory Workspace profile and uses the existing authenticated save RPC.
- CSV is a controlled export/import workflow, not a live ERP or MES connector.
- No OPC UA, MQTT, robot, CNC, PLC or equipment telemetry is connected in this phase.
- Imported values are not independently verified. Source metadata makes their origin traceable; it does not certify their correctness.
- Material positions are snapshot-based; no reservation, replenishment, purchase-order receipt or lot genealogy is inferred.
- The module does not claim MES, WMS, QMS, OEE, finite-capacity scheduling or inventory-accounting parity.

## Next integration sequence

1. Define canonical asset, work-centre, product, SKU, unit and operation identifiers.
2. Add explicit source-system connection records and customer-approved credentials/secrets handling.
3. Build read-only ERP/MES adapters with incremental sync, cursor/watermark, idempotency, retries and dead-letter handling.
4. Add reconciliation queues for unknown identifiers, unit conversions, duplicate orders and changed source records.
5. Connect machine events through an edge gateway and map verified events to work-centre execution records.
6. Keep imported/observed data separate from operator adjustments; retain both values and an audit trail.
7. Consider machine write/control paths only after separate safety, security and customer approval gates.

