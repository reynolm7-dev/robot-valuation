# Canonical factory identities, read-only connectors and equipment events

## Purpose

This phase establishes the identity and ingestion boundary between Halberd's factory model and external ERP, MES and equipment systems. The canonical model is Halberd-owned. External IDs are mapped explicitly; display names and fuzzy matches are never treated as identity.

## Canonical identity model

Supported entity types:
- Organisation and site
- Line and work centre
- Asset / machine
- Product and material
- Production order and operation

Each canonical identity has a stable Halberd ID, entity type, display name and optional base unit. A source mapping is a separate record containing source system, entity type, external ID and canonical ID. The same external ID may exist in different systems or entity types; it must resolve uniquely within its source/entity namespace.

Recommended ID convention: immutable, opaque IDs such as `asset-<uuid>`, `wc-<uuid>`, `material-<uuid>`, `order-<uuid>`. Do not encode mutable names, line locations or supplier part numbers into canonical IDs. Names and source IDs may change; canonical IDs should not.

## Connector boundary

The workspace registers ERP, MES and equipment-gateway connector definitions with an explicit `read_only` mode. It can preview JSON source batches, resolve external references against the mapping registry, suppress duplicate external IDs within a batch and across previously staged batches, and record matched/unmatched staging rows.

This release provides the connector contract and staging workflow, not live vendor-specific network adapters. It does not claim that SAP, Dynamics, Oracle, Odoo, Siemens Opcenter or another product is connected. No API credentials, access tokens or passwords are stored in the workspace. Connector endpoints must be HTTPS and must not embed query tokens or credentials. Live adapters must run server-side, use a customer-approved secret store, enforce GET/read-only scopes, validate tenant/site scope and use incremental cursors.

A production adapter should implement:
1. `testConnection()` — verify tenant, site and permissions without writes.
2. `fetchPage(cursor, watermark)` — read one bounded page only.
3. `normalise(record)` — map source fields to a versioned Halberd contract.
4. `checkpoint(cursor, watermark)` — advance only after durable staging.
5. Retry with bounded exponential backoff; preserve failed pages in a dead-letter queue.
6. Reconcile unmatched identifiers, unit conversions, source updates and deletes before promotion.

## Equipment event pipeline

Normalised event envelope:
- event ID and source system (idempotency key)
- event type and event timestamp
- external asset ID, optional work centre, production order and operation IDs
- optional quantity, unit, duration, state, reason and evidence reference

Supported event types: production count, cycle completed, downtime started/ended, machine state and alarm.

Incoming events are validated, de-duplicated by source-system/event-ID, mapped to canonical assets and retained as pending review. Unmapped assets remain unmatched. A duplicate delivery does not create another event or production record.

Only human-approved `production_count` and `cycle_completed` events with a positive quantity, unit, explicit `good` or `scrap` disposition, canonical asset, work centre and production order can generate a production actual. Scrap events populate scrap quantity, never good output. The actual retains the event ID, source, approver and approval time. Alarms, state changes and downtime events do not become output quantities.

This is an evidence-backed review gate, not an automatic MES posting system. A production event is not independently verified merely because a gateway reported it. Customer rules must establish which PLC/robot counter is authoritative, counter resets/rollovers, scrap classification, cycle completion semantics, shift boundaries and duplicate/replay windows before unattended promotion is considered.

## Persistence and security

Canonical identities, mappings, connector definitions, sync-batch staging, normalised events and approval references persist under `site.operations.integrations` in the existing versioned workspace profile and authenticated save boundary. Generated production actuals persist alongside existing execution records.

The browser workflow is a prototype for source contracts and human review. Live credentials, network calls, background jobs and production-grade secrets must not be added to client-side code or the profile JSON.

## Next implementation sequence

1. Select the first ERP/MES product and the first equipment/PLC/robot source from an actual pilot customer's environment.
2. Implement one server-side read-only adapter for each selected source, with tenant-scoped credentials, pagination, cursor recovery and audit logs.
3. Define versioned mappings for source work centres, assets, orders, operations, units and status codes.
4. Validate equipment counter semantics against operator shift sheets and MES totals; define reset, duplicate, scrap and time-zone handling.
5. Reconcile events to production orders and shifts; retain source observations and operator corrections separately.
6. Run shadow mode for multiple shifts. Compare event-derived actuals with the customer's authoritative MES/production records before enabling automated promotion.
7. Keep machine write/control paths out of scope.
